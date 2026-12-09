import { randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import { readRecoveryBody, recoveryResponse } from "@/lib/admin/recovery-http";
import { checkoutFailure, limitedStore } from "@/lib/checkout/http";
import { accountCommand } from "@/lib/account/store";
import { readIdentifiers } from "@/lib/account/identifier";
import { setSession } from "@/lib/account/http";
export async function POST(request: NextRequest) {
  const body = await readRecoveryBody(request), candidates = readIdentifiers(body?.identifier), code = typeof body?.code === "string" ? body.code.replace(/\D/g, "") : "";
  if (!body || Object.keys(body).length !== 2 || !candidates.length || !/^[0-9]{6}$/.test(code)) return recoveryResponse({ message: "Confira o código de 6 números." }, 400);
  try { await limitedStore(request, "account-verify"); } catch (error) { return checkoutFailure(error); }
  try {
    for (const identifier of candidates) {
      const token = randomBytes(32).toString("hex");
      const result = await accountCommand("verify", { ...identifier, code, session_token: token });
      if (result.ok === true) return setSession(recoveryResponse({ ok: true }), request, token);
    }
    return recoveryResponse({ message: "Código inválido ou vencido. Peça um novo código." }, 401);
  } catch { return recoveryResponse({ message: "Não foi possível entrar agora. Tente novamente." }, 503); }
}
