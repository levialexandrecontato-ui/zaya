import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { adminCookieOptions } from "@/lib/supabase/admin-cookies";
import type { Database } from "@/lib/supabase/database.types";

// Refresh only; authorization is repeated in every page and data access function.
export async function proxy(request: NextRequest) {
  const recoveryParameters = [...request.nextUrl.searchParams].filter(([name]) => name !== "_rsc");
  if (request.nextUrl.pathname === "/admin/reset-password" && recoveryParameters.length && !request.nextUrl.searchParams.has("code") && !(recoveryParameters.length === 1 && request.nextUrl.searchParams.get("estado") === "link-invalido")) {
    const clean = new URL("/admin/reset-password?estado=link-invalido", request.url);
    clean.host = request.headers.get("host") || clean.host;
    const redirected = NextResponse.redirect(clean, 303);
    redirected.headers.set("Cache-Control", "private, no-store, max-age=0");
    redirected.headers.set("Referrer-Policy", "no-referrer");
    return redirected;
  }
  if (request.nextUrl.pathname === "/admin/reset-password" && request.nextUrl.searchParams.has("code")) {
    const callback = new URL(request.url);
    callback.host = request.headers.get("host") || callback.host;
    callback.pathname = "/admin/reset-password/callback";
    const rewritten = NextResponse.rewrite(callback);
    rewritten.headers.set("Cache-Control", "private, no-store, max-age=0");
    rewritten.headers.set("Referrer-Policy", "no-referrer");
    return rewritten;
  }
  let response = NextResponse.next({ request });
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  response.headers.set("Pragma", "no-cache");
  response.headers.set("Expires", "0");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  response.headers.set("Referrer-Policy", "no-referrer");
  let config;
  try { config = getSupabaseConfig(); } catch { return response; }
  try {
    const supabase = createServerClient<Database>(config.url, config.publishableKey, {
      cookieOptions: adminCookieOptions,
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          const refreshed = NextResponse.next({ request });
          response.headers.forEach((value, key) => refreshed.headers.set(key, value));
          response.cookies.getAll().forEach(cookie => refreshed.cookies.set(cookie));
          cookiesToSet.forEach(({ name, value, options }) => refreshed.cookies.set(name, value, options));
          Object.entries(headers).forEach(([key, value]) => refreshed.headers.set(key, value));
          response = refreshed;
        },
      },
    });
    await supabase.auth.getClaims();
  } catch {
    // The DAL fails closed if Auth is unavailable. No provider error/secret is logged.
  }
  return response;
}

export const config = { matcher: ["/admin/:path*"] };
