import "server-only";
import type { NextRequest, NextResponse } from "next/server";
export const accountCookie = "zaya-conta";
export function sessionToken(request: NextRequest) {
  const value = request.cookies.get(accountCookie)?.value;
  return value && /^[a-f0-9]{64}$/.test(value) ? value : null;
}
export function setSession(response: NextResponse, request: NextRequest, token: string | null) {
  response.cookies.set(accountCookie, token ?? "", { httpOnly: true, secure: request.nextUrl.protocol === "https:", sameSite: "lax", path: "/", maxAge: token ? 30 * 86400 : 0 });
  return response;
}
