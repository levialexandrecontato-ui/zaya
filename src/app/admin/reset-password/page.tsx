import type { Metadata } from "next";
import { PasswordRecovery } from "@/components/admin/PasswordRecovery";

export const metadata: Metadata = { title: "Redefinir senha | Zaya Fest", referrer: "no-referrer" };
export default function ResetPasswordPage() { return <PasswordRecovery />; }
