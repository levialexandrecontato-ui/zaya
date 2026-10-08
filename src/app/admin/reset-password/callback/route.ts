import { NextResponse, type NextRequest } from "next/server";
import { createRecoveryClient, clearRecoveryCookies } from "@/lib/supabase/recovery";
import { recoveryPath } from "@/lib/supabase/recovery-cookies";
import { validateAdminRecovery } from "@/lib/admin/recovery";
import { readRecoveryBody, recoveryResponse, recoveryRequestOrigin } from "@/lib/admin/recovery-http";

export async function GET(request: NextRequest) {
  const destination = new URL(recoveryPath, recoveryRequestOrigin(request));
  let valid = false;
  try {
    const code = request.nextUrl.searchParams.get("code");
    const flowId = request.nextUrl.searchParams.get("sb_flow_id");
    const client = await createRecoveryClient();
    if (code && code.length <= 1024) {
      const exchanged = await client.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
      valid = !exchanged.error && await validateAdminRecovery(client);
    }
    if (!valid) { await client.auth.signOut({ scope: "local" }); await clearRecoveryCookies(); }
  } catch { await clearRecoveryCookies(); }
  if (!valid) destination.searchParams.set("estado", "link-invalido");
  // Redirect before rendering: auth codes never enter the React payload or UI.
  const response = NextResponse.redirect(destination, 303);
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

// Compatibility only for new implicit links generated in the Supabase dashboard.
// Browser erases the fragment BEFORE posting credentials; never log request bodies.
export async function POST(request: NextRequest) {
  const body = await readRecoveryBody(request);
  if (!body) return recoveryResponse({ status: "invalid" }, 400);
  try {
    const { access_token: accessToken, refresh_token: refreshToken, type } = body;
    if (type !== "recovery" || typeof accessToken !== "string" || accessToken.length > 8192 || typeof refreshToken !== "string" || refreshToken.length > 4096) return recoveryResponse({ status: "invalid" }, 400);
    const client = await createRecoveryClient();
    // Verify expiry/signature/recovery AMR before setSession can refresh an old JWT.
    if (!await validateAdminRecovery(client, accessToken)) { await clearRecoveryCookies(); return recoveryResponse({ status: "invalid" }, 401); }
    const imported = await client.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
    if (imported.error || !await validateAdminRecovery(client)) {
      await client.auth.signOut({ scope: "local" }); await clearRecoveryCookies();
      return recoveryResponse({ status: "invalid" }, 401);
    }
    return recoveryResponse({ status: "ready" });
  } catch { await clearRecoveryCookies(); return recoveryResponse({ status: "invalid" }, 401); }
}
