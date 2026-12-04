import console from "node:console";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import process from "node:process";

const [, , advisoryPath, toolsDirectory] = process.argv;
const semver = createRequire(resolve(toolsDirectory, "package.json"))("semver");
const advisory = JSON.parse(readFileSync(advisoryPath, "utf8"));
const { packages } = JSON.parse(readFileSync("package-lock.json", "utf8"));

if (!packages || !Array.isArray(advisory.vulnerabilities) || !advisory.ghsa_id) {
  throw new Error("Expected a GitHub advisory and an npm lockfile with package entries.");
}

function inlineCode(value) {
  return "`" + String(value).replace(/[`\r\n]/g, " ") + "`";
}

const npmEntries = advisory.vulnerabilities.filter(({ package: dependency }) => {
  return dependency.ecosystem === "npm";
});

console.log(`## ${inlineCode(advisory.ghsa_id)} — dependency triage`);
console.log(`\nAdvisory severity: ${inlineCode(advisory.severity ?? "unknown")}`);
console.log(`\nSource: https://github.com/advisories/${encodeURIComponent(advisory.ghsa_id)}`);

if (advisory.withdrawn_at || npmEntries.length === 0) {
  console.log("\n**Inconclusive:** the advisory was withdrawn or has no npm entries.");
  process.exit(0);
}

const installed = Object.entries(packages).filter(([path, entry]) => {
  return path.includes("node_modules/") && !entry.link;
});
const options = { includePrerelease: true };
let matched = false;
let needsReview = false;

for (const { package: dependency, vulnerable_version_range, first_patched_version } of npmEntries) {
  const range = semver.validRange(vulnerable_version_range?.replace(/,/g, " "), options);
  const locked = installed.filter(([path, entry]) => {
    return (entry.name ?? path.split("node_modules/").at(-1)) === dependency.name;
  });

  for (const [path, { version }] of locked) {
    if (!range || !semver.valid(version)) {
      needsReview = true;
      console.log(
        `\n- Manual review needed for ${inlineCode(path)}: version or range unavailable.`,
      );
      continue;
    }
    if (semver.satisfies(version, range, options)) {
      matched = true;
      console.log(
        `\n- ${inlineCode(path)} at ${inlineCode(version)} matches ${inlineCode(vulnerable_version_range)}. Listed patched version: ${inlineCode(first_patched_version ?? "not listed")}.`,
      );
    }
  }
}

const verdict = matched
  ? "Version match"
  : needsReview
    ? "Inconclusive"
    : "No locked version match";
console.log(`\n**Verdict: ${verdict}.**`);
console.log(
  "\nThis check compares the committed npm lockfile with the advisory. Deployment versions and application impact require separate review.",
);
