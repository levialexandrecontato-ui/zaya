import type { NextRequest } from "next/server";
import { readRecoveryBody, recoveryResponse } from "@/lib/admin/recovery-http";
import { AccountError, accountCommand } from "@/lib/account/store";
import { sessionToken, setSession } from "@/lib/account/http";
// Liga ou desliga os lembretes de aniversário/mêsversário no WhatsApp (vale para todas as reservas da cliente).
export async function POST(request: NextRequest) {
  const token = sessionToken(request), body = await readRecoveryBody(request);
  if (!token) return recoveryResponse({ message: "Entre na sua conta." }, 401);
  if (!body || typeof body.enabled !== "boolean") return recoveryResponse({ message: "Não foi possível salvar." }, 400);
  try { return recoveryResponse(await accountCommand("reminders", { session_token: token, enabled: String(body.enabled) })); }
  catch (error) { return error instanceof AccountError && error.code === "DENIED" ? setSession(recoveryResponse({ message: "Sua sessão terminou. Entre novamente." }, 401), request, null) : recoveryResponse({ message: "Não foi possível salvar agora." }, 503); }
}
