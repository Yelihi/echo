/** @jest-environment node */

import { afterEach, expect, jest, test } from "@jest/globals";
import { NextRequest } from "next/server";

jest.mock("server-only", () => ({}));
jest.mock("@supabase/ssr", () => ({ createServerClient: jest.fn() }));

const origin = "https://echo.example.com";
const authCookie = "sb-project-auth-token";

afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

test.each([
  { path: "/login", userId: "user-1", claimsUserId: "user-1", redirect: "/home" },
  { path: "/login", userId: null, claimsUserId: "user-1", redirect: null },
  { path: "/home", userId: "user-1", claimsUserId: "user-1", redirect: null },
  { path: "/role-playing", userId: null, claimsUserId: null, redirect: "/login" },
])(
  "propagates auth cookie updates for $path with Auth user $userId and claims user $claimsUserId",
  async ({ path, userId, claimsUserId, redirect }) => {
    // Given
    const { createServerClient } = await import("@supabase/ssr");
    const { proxy } = await import("@/proxy");
    jest.replaceProperty(process, "env", {
      ...process.env,
      NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test-key",
    });
    const request = new NextRequest(new URL(path, origin), {
      headers: { cookie: `${authCookie}=stale` },
    });
    const updatedValue = userId ? "refreshed" : "";
    const maxAge = userId ? 3600 : 0;
    const cacheControl = "private, no-cache, no-store, must-revalidate, max-age=0";
    const getUser = jest.fn();
    const getClaims = jest.fn();

    jest.mocked(createServerClient).mockImplementationOnce((_url, _key, { cookies }) => {
      if (!("getAll" in cookies) || !cookies.setAll) {
        throw new Error("Expected the Supabase SSR cookie adapter");
      }
      const { getAll, setAll } = cookies;
      const updateCookies = async () => {
        expect(await getAll()).toContainEqual({ name: authCookie, value: "stale" });
        await setAll(
          [{ name: authCookie, value: updatedValue, options: { path: "/", maxAge, secure: true } }],
          { "Cache-Control": cacheControl, Expires: "0", Pragma: "no-cache" },
        );
      };
      getUser.mockImplementation(async () => {
        await updateCookies();
        return { data: { user: userId ? { id: userId } : null } };
      });
      getClaims.mockImplementation(async () => {
        if (path !== "/login") await updateCookies();
        return { data: claimsUserId ? { claims: { sub: claimsUserId } } : null };
      });
      return { auth: { getUser, getClaims } } as ReturnType<typeof createServerClient>;
    });

    // When
    const response = await proxy(request);

    // Then
    expect(getUser).toHaveBeenCalledTimes(path === "/login" ? 1 : 0);
    expect(getClaims).toHaveBeenCalledTimes(path === "/login" ? 0 : 1);
    expect(response.headers.get("location")).toBe(redirect ? origin + redirect : null);
    expect(response.status).toBe(redirect ? 307 : 200);
    expect(response.headers.get("set-cookie")).toContain(`${authCookie}=${updatedValue}`);
    expect(response.cookies.get(authCookie)).toMatchObject({
      value: updatedValue,
      path: "/",
      maxAge,
      secure: true,
    });
    expect(response.headers.get("cache-control")).toBe(cacheControl);
    expect(response.headers.get("expires")).toBe("0");
    expect(response.headers.get("pragma")).toBe("no-cache");
    if (!redirect) {
      expect(response.headers.get("x-middleware-request-cookie")).toBe(
        `${authCookie}=${updatedValue}`,
      );
    }
  },
);
