import type { NextRequest } from "next/server";
import { createRecoveryClient, clearRecoveryCookies } from "@/lib/supabase/recovery";
import { createClient } from "@/lib/supabase/server";
import { validateAdminRecovery } from "@/lib/admin/recovery";
import { validateNewPassword } from "@/lib/admin/password-policy";
import { readRecoveryBody, recoveryResponse } from "@/lib/admin/recovery-http";

export async function POST(request: NextRequest) {
  const body = await readRecoveryBody(request);
  if (!body) return recoveryResponse({ status: "invalid" }, 400);
  const passwordError = validateNewPassword(body.password, body.confirmation);
  if (passwordError) return recoveryResponse({ status: "password-error", message: passwordError }, 400);
  let passwordChanged = false;
  try {
    const client = await createRecoveryClient();
    if (!await validateAdminRecovery(client)) {
      await clearRecoveryCookies(); return recoveryResponse({ status: "invalid" }, 401);
    }
    const { data, error } = await client.auth.updateUser({ password: body.password as string });
    if (error) return recoveryResponse({ status: "password-error", message: error.code === "weak_password" ? "Escolha uma senha mais forte e tente novamente." : "Não foi possível alterar a senha. Gere um novo link ou tente novamente." }, 400);
    passwordChanged = true;
    // Remove any previous same-user admin session; recovery never grants a panel cookie.
    const admin = await createClient();
    const existing = await admin.auth.getUser();
    if (existing.data.user?.id === data.user.id) await admin.auth.signOut({ scope: "local" });
    const ended = await client.auth.signOut({ scope: "local" });
    await clearRecoveryCookies(true);
    if (ended.error) return recoveryResponse({ status: "finish-error", message: "A senha foi alterada. Não foi possível finalizar a sessão; entre novamente." }, 503);
    return recoveryResponse({ status: "changed" });
  } catch {
    if (passwordChanged) {
      await clearRecoveryCookies(true);
      return recoveryResponse({ status: "finish-error", message: "A senha foi alterada. Não foi possível confirmar o encerramento da recuperação; volte ao login." }, 503);
    }
    return recoveryResponse({ status: "unavailable", message: "Não foi possível concluir agora. Tente novamente." }, 503);
  }
}
