import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BookingPayment } from "@/components/checkout/Checkout";
export const metadata: Metadata = { title: "Sua reserva | Zaya Fest", robots: { index: false, follow: false }, referrer: "no-referrer" };
export default async function BookingPage({ params }: { params: Promise<{ publicCode: string }> }) {
  const { publicCode } = await params;
  if (!/^ZF-[0-9]{6,30}$/.test(publicCode)) notFound();
  return <BookingPayment code={publicCode} />;
}
