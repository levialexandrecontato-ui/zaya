import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BalancePayment } from "@/components/checkout/Checkout";
export const metadata: Metadata = { title: "Pagar restante | Zaya Fest", robots: { index: false, follow: false }, referrer: "no-referrer" };
export default async function BalancePage({ params, searchParams }: { params: Promise<{ publicCode: string }>; searchParams: Promise<{ t?: string | string[] }> }) {
  const { publicCode } = await params, { t } = await searchParams;
  if (!/^ZF-[0-9]{6,30}$/.test(publicCode)) notFound();
  return <BalancePayment code={publicCode} token={typeof t === "string" ? t : ""} />;
}
