import console from "node:console";
import { spawnSync } from "node:child_process";
import {
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    config: { type: "string" },
    check: { type: "boolean" },
    advisory: { type: "string" },
    repo: { type: "string" },
    limit: { type: "string", default: "1" },
  },
});
const configPath = values.config ?? new URL("projects.json", import.meta.url);
const instructions = readFileSync(new URL("review.md", import.meta.url), "utf8");
const projects = JSON.parse(readFileSync(configPath, "utf8"));
const state = resolve(
  process.env.ECHO_SECURITY_MONITOR_STATE ?? join(homedir(), ".local/state", "security-monitor"),
);
const codexEnv = { ...process.env };
const reviewLimit = Number(values.limit);
if (!Number.isSafeInteger(reviewLimit) || reviewLimit < 1) {
  throw new Error("--limit must be a positive integer.");
}
for (const key of [
  "OPENAI_API_KEY",
  "CODEX_API_KEY",
  "CODEX_ACCESS_TOKEN",
  "GH_TOKEN",
  "GITHUB_TOKEN",
]) {
  delete codexEnv[key];
}

if (
  !Array.isArray(projects) ||
  projects.length === 0 ||
  !projects.every(
    ({ repository, branch }) =>
      /^[\w.-]+\/[\w.-]+$/.test(repository) &&
      !repository.split("/").some((part) => part === "." || part === "..") &&
      typeof branch === "string" &&
      branch.length > 0,
  ) ||
  new Set(projects.map(({ repository }) => repository.toLowerCase())).size !== projects.length
) {
  throw new Error("Configure unique owner/repository and branch pairs in projects.json.");
}

if (
  values.advisory &&
  (values.check ||
    !values.repo ||
    !/^GHSA-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/.test(values.advisory))
) {
  throw new Error("Use --repo owner/repo --advisory GHSA-xxxx-xxxx-xxxx for a manual review.");
}

const selected = projects.filter(({ repository }) => !values.repo || repository === values.repo);
if (!selected.length) throw new Error("The requested repository is not in the project list.");

function command(program, args, options = {}) {
  const result = spawnSync(program, args, {
    encoding: "utf8",
    timeout: 90_000,
    killSignal: "SIGKILL",
    maxBuffer: 12 * 1024 * 1024,
    ...options,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      `${program} exited with ${result.status}: ${result.stderr?.trim().slice(0, 1000) ?? ""}`,
    );
  }
  return result.stdout?.trim() ?? "";
}

function ghJson(...args) {
  return JSON.parse(command("gh", ["api", ...args]));
}

function review(project, advisory, report) {
  if (existsSync(report)) return false;

  const login = spawnSync("codex", ["login", "status"], {
    env: codexEnv,
    encoding: "utf8",
    timeout: 15_000,
  });
  if (login.error) throw login.error;
  if (login.status !== 0 || !/logged in using chatgpt/i.test(login.stdout + login.stderr)) {
    throw new Error("Sign in to Codex with ChatGPT before running a model review.");
  }

  const { sha } = ghJson(
    `repos/${project.repository}/commits/${encodeURIComponent(project.branch)}`,
  );
  if (!/^[a-f0-9]{40}$/.test(sha)) throw new Error("GitHub did not return a commit SHA.");

  const temporary = mkdtempSync(join(tmpdir(), "security-review-"));
  const archive = join(temporary, "source.tar.gz");
  const checkout = join(temporary, "source");
  const answer = join(temporary, "report.md");
  try {
    mkdirSync(checkout, { mode: 0o700 });
    const archiveFd = openSync(archive, "w", 0o600);
    try {
      command("gh", ["api", `repos/${project.repository}/tarball/${sha}`], {
        stdio: ["ignore", archiveFd, "pipe"],
      });
    } finally {
      closeSync(archiveFd);
    }
    command("tar", ["-xzf", archive, "-C", checkout, "--strip-components", "1"]);
    const prompt = [
      instructions,
      `Repository: ${project.repository}\nCommit: ${sha}`,
      "Advisory evidence (JSON):",
      JSON.stringify(advisory, null, 2),
    ].join("\n\n");
    command(
      "codex",
      [
        "--ask-for-approval",
        "never",
        "exec",
        "--sandbox",
        "read-only",
        "--skip-git-repo-check",
        "--ephemeral",
        "--output-last-message",
        answer,
        "-",
      ],
      { cwd: checkout, env: codexEnv, input: prompt, timeout: 10 * 60_000 },
    );
    const body = readFileSync(answer, "utf8").trim();
    if (!body) throw new Error("Codex returned an empty report.");
    mkdirSync(dirname(report), { recursive: true, mode: 0o700 });
    const pending = `${report}.${process.pid}.tmp`;
    writeFileSync(
      pending,
      `# ${project.repository} dependency review\n\nCommit: ${sha}\n\n${body}\n`,
      {
        mode: 0o600,
      },
    );
    renameSync(pending, report);
    console.log(`Report: ${report}`);
    return true;
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

function inspect(project) {
  if (values.advisory) {
    const advisory = ghJson(`advisories/${values.advisory}`);
    const report = join(state, project.repository, `manual-${values.advisory}.md`);
    if (!review(project, advisory, report)) console.log(`Previously reviewed: ${report}`);
    return [];
  }

  const rows = command("gh", [
    "api",
    "--paginate",
    `repos/${project.repository}/dependabot/alerts?state=open&per_page=100`,
    "--jq",
    ".[] | @json",
  ]);
  const open = rows ? rows.split("\n").map((row) => JSON.parse(row)) : [];
  const urgent = open.filter(
    (alert) =>
      Number.isSafeInteger(alert.number) &&
      ["critical", "high"].includes(alert.security_advisory?.severity),
  );
  console.log(`${project.repository}: ${open.length} open, ${urgent.length} High/Critical`);
  if (values.check) return [];

  return urgent
    .map((alert) => ({
      project,
      alert,
      report: join(state, project.repository, `dependabot-${alert.number}.md`),
    }))
    .filter(({ report }) => !existsSync(report));
}

function inspectAll() {
  const candidates = [];
  for (const project of selected) {
    try {
      candidates.push(...inspect(project));
    } catch (error) {
      process.exitCode = 1;
      console.error(`${project.repository}: ${error.message}`);
    }
  }
  candidates.sort((a, b) => {
    const critical = (item) => Number(item.alert.security_advisory.severity === "critical");
    return (
      critical(b) - critical(a) ||
      (b.alert.created_at ?? "").localeCompare(a.alert.created_at ?? "")
    );
  });
  for (const { project, alert, report } of candidates.slice(0, reviewLimit)) {
    try {
      review(project, alert, report);
    } catch (error) {
      process.exitCode = 1;
      console.error(`${project.repository} alert #${alert.number}: ${error.message}`);
    }
  }
}

if (values.check) {
  inspectAll();
} else {
  mkdirSync(state, { recursive: true, mode: 0o700 });
  const lock = join(state, "running.lock");
  try {
    mkdirSync(lock, { mode: 0o700 });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    throw new Error(`The monitor is already running. Lock: ${lock}`);
  }
  try {
    inspectAll();
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
}
