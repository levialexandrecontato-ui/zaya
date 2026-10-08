"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/admin/access";

export async function loginAdmin(formData: FormData) {
  const email = formData.get("email");
  const password = formData.get("password");
  if (typeof email !== "string" || typeof password !== "string" || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || password.length < 1 || password.length > 256) {
    redirect("/admin/login?erro=acesso");
  }
  let authorized = false;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    if (!error && data.user && !data.user.is_anonymous) {
      const { data: allowed, error: roleError } = await supabase.rpc("current_admin_access");
      authorized = !roleError && allowed === true;
    }
    // Never retain an administrative cookie for a customer or an unverified role.
    if (!authorized) await supabase.auth.signOut({ scope: "local" });
  } catch {
    // Uniform response; no email, password, token or provider error is logged.
  }
  if (!authorized) redirect("/admin/login?erro=acesso");
  redirect("/admin");
}

export async function logoutAdmin() {
  const supabase = await requireAdmin();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/admin/login");
}
