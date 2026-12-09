import type { NextRequest } from "next/server";
import { recoveryResponse } from "@/lib/admin/recovery-http";
import { AccountError, accountCommand } from "@/lib/account/store";
import { sessionToken, setSession } from "@/lib/account/http";
export async function GET(request: NextRequest) {
  const token = sessionToken(request);
  if (!token) return recoveryResponse({ message: "Entre na sua conta." }, 401);
  try { return recoveryResponse(await accountCommand("session", { session_token: token })); }
  catch (error) { return error instanceof AccountError && error.code === "DENIED" ? setSession(recoveryResponse({ message: "Sua sessão terminou. Entre novamente." }, 401), request, null) : recoveryResponse({ message: "Não foi possível carregar sua conta agora." }, 503); }
}
