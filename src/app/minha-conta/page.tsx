import type { Metadata } from "next";
import { AccountArea } from "@/components/account/AccountArea";
export const metadata: Metadata = { title: "Minha conta | Zaya Fest", robots: { index: false, follow: false }, referrer: "no-referrer" };
export default function AccountPage() { return <AccountArea />; }
