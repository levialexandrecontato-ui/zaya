import type { Metadata } from "next";
import { Checkout } from "@/components/checkout/Checkout";
export const metadata: Metadata = { title: "Reserve sua decoração | Zaya Fest", robots: { index: false, follow: false }, referrer: "no-referrer" };
export default function CheckoutPage() { return <Checkout />; }
