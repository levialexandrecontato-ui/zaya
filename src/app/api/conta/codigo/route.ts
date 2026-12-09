import { randomInt } from "node:crypto";
import type { NextRequest } from "next/server";
import { readRecoveryBody, recoveryResponse } from "@/lib/admin/recovery-http";
import { checkoutFailure, limitedStore } from "@/lib/checkout/http";
import { accountCommand } from "@/lib/account/store";
import { readIdentifiers } from "@/lib/account/identifier";
import { sendLoginCode } from "@/lib/notifications/otp";
// Resposta igual para conta existente ou não, para não revelar cadastros.
const sent = "Se encontrarmos uma reserva com esse dado, você vai receber um código no WhatsApp cadastrado.";
export async function POST(request: NextRequest) {
  const body = await readRecoveryBody(request), candidates = readIdentifiers(body?.identifier);
  if (!body || Object.keys(body).length !== 1 || !candidates.length) return recoveryResponse({ message: "Informe seu CPF, e-mail ou WhatsApp." }, 400);
  try { await limitedStore(request, "account-code"); } catch (error) { return checkoutFailure(error); }
  try {
    for (const identifier of candidates) {
      const code = String(randomInt(0, 1000000)).padStart(6, "0");
      const result = await accountCommand("request", { ...identifier, code });
      if (result.found !== true) continue;
      if (result.limited === true) return recoveryResponse({ message: "Você pediu vários códigos. Aguarde 15 minutos e tente de novo." }, 429);
      if (typeof result.phone === "string" && !(await sendLoginCode(result.phone, code))) return recoveryResponse({ message: "Não foi possível enviar o código agora. Tente novamente em instantes." }, 503);
      break;
    }
    return recoveryResponse({ message: sent });
  } catch { return recoveryResponse({ message: "Não foi possível enviar o código agora. Tente novamente em instantes." }, 503); }
}
