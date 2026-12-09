import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { balancePath } from "@/lib/account/links";
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };
export default async function PayLink({ params }: { params: Promise<{ ref: string }> }) {
  const path = balancePath((await params).ref);
  if (!path) notFound();
  redirect(path);
}
