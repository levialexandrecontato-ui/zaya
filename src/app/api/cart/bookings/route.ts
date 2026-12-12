import type { NextRequest } from "next/server";
import { readRecoveryBody, recoveryResponse } from "@/lib/admin/recovery-http";
import { checkoutCookie, checkoutFailure, limitedStore } from "@/lib/checkout/http";
import { readCustomer, readCheckoutItems } from "@/lib/checkout/validation";
import { validDate } from "@/lib/commerce/validation";
import { queueBookingNotification } from "@/lib/notifications/customer";
import { readPersonalization, savePersonalization } from "@/lib/checkout/personalization";
export async function POST(request: NextRequest) {
  const body = await readRecoveryBody(request), token = checkoutCookie(request);
  const items = readCheckoutItems(body?.items), customer = readCustomer(body?.customer);
  if (!token || !body || Object.keys(body).some(k => !["items", "date", "customer", "personalization"].includes(k)) || !items?.length || !validDate(body.date) || !customer) return recoveryResponse({ message: "Confira os dados, os itens e a data da festa." }, 400);
  // Tema, nome e idade do aniversariante são obrigatórios antes de criar a reserva.
  const personal = readPersonalization(body.personalization);
  if (!personal || !personal.honoree || personal.age === null) return recoveryResponse({ message: "Informe o tema, o nome e a idade do aniversariante." }, 400);
  try {
    const store = await limitedStore(request, "booking-create");
    const booking = await store.command("create", { items, date: body.date, customer }, token);
    if (typeof booking.code === "string" && /^ZF-[0-9]{6,30}$/.test(booking.code)) {
      // Tema, nome e idade: falha ao gravar aqui não impede a reserva (dá para mandar pelo WhatsApp).
      const saved = await savePersonalization(booking.code, body.personalization).catch(() => false);
      queueBookingNotification(booking.code, "BOOKING_CREATED");
      return recoveryResponse({ ...booking, personalization_saved: saved });
    }
    return recoveryResponse(booking);
  } catch (error) { return checkoutFailure(error); }
}
