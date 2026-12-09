import type { NextRequest } from "next/server";
import { readRecoveryBody, recoveryResponse } from "@/lib/admin/recovery-http";
import { accountCommand } from "@/lib/account/store";
import { sessionToken, setSession } from "@/lib/account/http";
export async function POST(request: NextRequest) {
  const body = await readRecoveryBody(request), token = sessionToken(request);
  if (!body) return recoveryResponse({ message: "Não foi possível sair." }, 400);
  if (token) { try { await accountCommand("logout", { session_token: token }); } catch { /* O cookie é apagado de qualquer forma. */ } }
  return setSession(recoveryResponse({ ok: true }), request, null);
}
