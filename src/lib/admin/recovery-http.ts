import "server-only";
import { NextResponse, type NextRequest } from "next/server";

export function recoveryRequestOrigin(request: NextRequest) {
  // NextURL normalizes 127.0.0.1 to localhost. Preserve the actual Host so
  // same-origin POSTs and PKCE redirects keep the browser's cookie origin.
  const host = request.headers.get("host");
  if (!host) return request.nextUrl.origin;
  const origin = new URL(`${request.nextUrl.protocol}//${host}`);
  if (origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) throw new Error("Invalid request origin");
  return origin.origin;
}

export function recoveryResponse(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store, max-age=0", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow" } });
}

export async function readRecoveryBody(request: NextRequest): Promise<Record<string, unknown> | null> {
  // Cookie-based POSTs must come from this origin; no cross-origin token injection.
  if (request.headers.get("origin") !== recoveryRequestOrigin(request) || !request.headers.get("content-type")?.startsWith("application/json")) return null;
  if (!request.body || Number(request.headers.get("content-length") || 0) > 16384) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 16384) { await reader.cancel(); return null; }
      chunks.push(value);
    }
    const buffer = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { buffer.set(chunk, offset); offset += chunk.byteLength; }
    const parsed: unknown = JSON.parse(new TextDecoder().decode(buffer));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null;
  } catch { return null; }
}
