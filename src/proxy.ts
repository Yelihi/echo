import { createServerClient, type SetAllCookies } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/shared/lib/supabase/database.types";
import { getSupabaseServerConfig } from "@/shared/lib/supabase/server";

export async function proxy(request: NextRequest) {
  const { url, publishableKey } = getSupabaseServerConfig();
  const authCookies: Parameters<SetAllCookies>[0] = [];
  const authHeaders = new Headers();
  const supabase = createServerClient<Database>(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        authCookies.push(...cookiesToSet);
        for (const [name, value] of Object.entries(headers)) {
          authHeaders.set(name, value);
        }
      },
    },
  });

  // 로그인을 안 한 상태로 대시보드(/dashboard) 등의 보호된 페이지에 접근할 때
  // NAVIGATION_MENU(widgets/navigation/config/const.ts)의 경로와 일치해야 합니다.
  const protectedRoutes = [
    "/home",
    "/my-page",
    "/sessions",
    "/role-playing",
    "/sentence-memorization",
    "/recording-management",
    // 세션 결과 화면
    "/roleplay-sessions",
    "/memorization-sessions",
  ];
  const pathname = request.nextUrl.pathname;
  let redirectPath: string | undefined;
  if (pathname.startsWith("/login")) {
    // A revoked session can still have a valid JWT. Check Auth before sending it back to /home.
    const { data } = await supabase.auth.getUser();
    if (data.user) redirectPath = "/home";
  } else {
    const { data, error } = await supabase.auth.getClaims();
    if (
      (error || !data?.claims.sub) &&
      protectedRoutes.some((route) => pathname.startsWith(route))
    ) {
      redirectPath = "/login";
    }
  }

  let response: NextResponse;
  if (redirectPath) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = redirectPath;
    response = NextResponse.redirect(redirectUrl);
  } else {
    response = NextResponse.next({ request: { headers: request.headers } });
  }

  for (const { name, value, options } of authCookies) {
    response.cookies.set(name, value, options);
  }
  authHeaders.forEach((value, name) => response.headers.set(name, value));

  return response;
}

// 미들웨어가 실행될 경로 지정
export const config = {
  matcher: [
    /*
     * 다음으로 시작하는 경로를 제외한 모든 요청 경로에 미들웨어 적용:
     * - _next/static (정적 파일)
     * - _next/image (이미지 최적화 파일)
     * - favicon.ico (파비콘 파일)
     * - 이미지 파일 확장자들 (svg, png, jpg, jpeg, gif, webp)
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
