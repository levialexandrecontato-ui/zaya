import { timingSafeEqual, createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { recoveryResponse } from "@/lib/admin/recovery-http";
import { dueReminders, notifyBooking } from "@/lib/notifications/customer";
export const runtime = "nodejs";
export const maxDuration = 60;
// Lembretes diários: restante (3 dias antes do prazo e no dia) e aviso de retirada na véspera da festa. Cron da Vercel.
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET, header = request.headers.get("authorization") ?? "";
  const digest = (value: string) => createHash("sha256").update(value).digest();
  if (!secret || secret.length < 32 || !timingSafeEqual(digest(header), digest(`Bearer ${secret}`))) return recoveryResponse({ ok: false }, 401);
  try {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    let sent = 0;
    const due = await dueReminders();
    for (const row of due) sent += (await notifyBooking(row.code, row.event, { today }).catch(() => ({ sent: 0 }))).sent;
    return recoveryResponse({ ok: true, due: due.length, sent });
  } catch { return recoveryResponse({ ok: false }, 503); }
}
