import type { NextRequest } from "next/server";
import { getAdminAccess } from "@/lib/admin/access";
import { readRecoveryBody, recoveryResponse } from "@/lib/admin/recovery-http";
import { notificationRecipients } from "@/lib/notifications/phone";

export async function POST(request: NextRequest) {
  const access = await getAdminAccess();
  if (access.status !== "allowed") return recoveryResponse({ message: "Acesso administrativo necessário." }, access.status === "forbidden" ? 403 : 401);
  const body = await readRecoveryBody(request);
  const recipients = body && notificationRecipients(body.enabled, body.phone1, body.phone2);
  if (!recipients) return recoveryResponse({ message: "Informe números válidos e distintos. Para ativar, preencha o Número 1." }, 400);
  try {
    const { error } = await access.supabase.rpc("admin_notification_settings", { p_enabled: recipients.enabled, p_phone_1: recipients.phone1, p_phone_2: recipients.phone2 });
    return error ? recoveryResponse({ message: "Não foi possível salvar a configuração." }, 503) : recoveryResponse({ message: "Destinatários salvos. Os avisos automáticos de novas reservas e sinais pagos irão para estes números." });
  } catch { return recoveryResponse({ message: "Configuração temporariamente indisponível." }, 503); }
}
