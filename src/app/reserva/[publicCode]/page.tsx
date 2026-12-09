import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { balancePath } from "@/lib/account/links";
import { BookingPayment } from "@/components/checkout/Checkout";
export const metadata: Metadata = { title: "Sua reserva | Zaya Fest", robots: { index: false, follow: false }, referrer: "no-referrer" };
export default async function BookingPage({ params }: { params: Promise<{ publicCode: string }> }) {
  const { publicCode } = await params;
  // Link do WhatsApp ("Ver minha reserva") traz o token da reserva junto do código.
  const linked = balancePath(publicCode);
  if (linked) redirect(linked);
  if (!/^ZF-[0-9]{6,30}$/.test(publicCode)) notFound();
  return <BookingPayment code={publicCode} />;
}
