import { createRecoveryClient, clearRecoveryCookies } from "@/lib/supabase/recovery";
import { validateAdminRecovery } from "@/lib/admin/recovery";
import { recoveryResponse } from "@/lib/admin/recovery-http";

export async function GET() {
  try {
    const client = await createRecoveryClient();
    if (await validateAdminRecovery(client)) return recoveryResponse({ status: "ready" });
    await client.auth.signOut({ scope: "local" });
  } catch { /* Return a generic failure, never provider errors or credentials. */ }
  await clearRecoveryCookies();
  return recoveryResponse({ status: "invalid" });
}
