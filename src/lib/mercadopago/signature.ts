import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
// Matches the current official sdk-nodejs src/utils/webhook/index.ts manifest.
// Orders IDs preserve case: the current official validator does not lowercase them.
// Require all three fields for this application, even though the generic SDK allows missing pairs.
export function verifyMercadoPagoWebhookSignature(input: { signature: string | null; requestId: string | null; dataId: string | null; secret: string }) {
  if (!input.secret || !input.signature || input.signature.length > 1024 || !input.requestId || !/^[a-zA-Z0-9_-]{1,200}$/.test(input.requestId) || !input.dataId || !/^ORD[a-zA-Z0-9]{10,100}$/.test(input.dataId)) return false;
  const parts = new Map<string, string>();
  for (const part of input.signature.split(",")) {
    const eq = part.indexOf("="); if (eq < 0) return false;
    const key = part.slice(0, eq).trim().toLowerCase(), value = part.slice(eq + 1).trim();
    if (parts.has(key)) return false; parts.set(key, value);
  }
  const ts = parts.get("ts"), hash = parts.get("v1");
  if (!ts || !/^\d{1,16}$/.test(ts) || BigInt(ts) <= BigInt(0) || !hash || !/^[a-fA-F0-9]{64}$/.test(hash)) return false;
  const expected = createHmac("sha256", input.secret).update(`id:${input.dataId};request-id:${input.requestId};ts:${ts};`).digest();
  // No short age tolerance: signed provider retries may arrive much later. DB reconciliation is idempotent.
  return timingSafeEqual(expected, Buffer.from(hash, "hex"));
}
