import type { NextRequest } from "next/server";
import { createRecoveryClient } from "@/lib/supabase/recovery";
import { recoveryPath } from "@/lib/supabase/recovery-cookies";
import { readRecoveryBody, recoveryResponse, recoveryRequestOrigin } from "@/lib/admin/recovery-http";

export async function POST(request: NextRequest) {
  const body = await readRecoveryBody(request);
  if (!body || typeof body.email !== "string" || body.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())) return recoveryResponse({ status: "invalid-email" }, 400);
  const origin = recoveryRequestOrigin(request);
  const productionOrigins = ["https://zayafest.com.br", "https://www.zayafest.com.br"];
  const developmentOrigin = process.env.NODE_ENV === "development" && ["http://localhost:3000", "http://127.0.0.1:3000"].includes(origin);
  const redirectOrigin = productionOrigins.includes(origin) || developmentOrigin ? origin : productionOrigins[0];
  try {
    const client = await createRecoveryClient();
    await client.auth.resetPasswordForEmail(body.email.trim().toLowerCase(), { redirectTo: `${redirectOrigin}${recoveryPath}` });
  } catch { /* Uniform response also for unknown accounts/provider failures. */ }
  // No account enumeration: this does not confirm delivery or membership.
  return recoveryResponse({ status: "requested" }, 202);
}
