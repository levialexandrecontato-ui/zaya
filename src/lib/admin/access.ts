import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseConfig } from "@/lib/supabase/config";

export const getAdminAccess = cache(async () => {
  try { getSupabaseConfig(); } catch { return { status: "unconfigured" } as const; }
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return { status: "signed-out" } as const;
    if (data.user.is_anonymous) return { status: "forbidden" } as const;
    // Fresh DB lookup; user_metadata and app_metadata do not confer permission.
    // SQL additionally verifies a live Auth session and an active membership.
    const { data: allowed, error: roleError } = await supabase.rpc("current_admin_access");
    if (roleError) return { status: "unavailable" } as const;
    if (allowed !== true) return { status: "forbidden" } as const;
    return { status: "allowed", supabase } as const;
  } catch { return { status: "unavailable" } as const; }
});

export async function requireAdmin() {
  const access = await getAdminAccess();
  if (access.status === "forbidden") redirect("/admin/acesso-negado");
  if (access.status !== "allowed") redirect("/admin/login");
  return access.supabase;
}
