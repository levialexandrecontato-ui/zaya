import "server-only";
import { randomUUID } from "node:crypto";
import type { OrderGetDiagnostic } from "./client";

type Stage = "configuration" | "initialize_store" | "initialize_provider" | "order_get" | "order_response_validation" | "reconciliation" | "rpc_context" | "rpc_reconcile" | "rpc_issue";
type Failure = "MP_WEBHOOK_CONFIG_UNAVAILABLE" | "MP_WEBHOOK_PROCESSING_FAILURE";
const safeCodes = new Set(["MP_UNAVAILABLE", "MP_NETWORK_UNCERTAIN", "MP_INVALID_RESPONSE", "MP_INVALID_ID", "CHECKOUT_UNAVAILABLE", "OWNERSHIP_DENIED", "CHECKOUT_REVIEW", "ORDER_MISMATCH"]);

function errorCode(error: unknown): string {
  try {
    if (error && typeof error === "object" && "code" in error) {
      const code = error.code;
      if (typeof code === "string" && (safeCodes.has(code) || /^MP_HTTP_[1-5][0-9]{2}$/.test(code))) return code;
    }
  } catch { /* Even a throwing property accessor must not break diagnostics. */ }
  return "UNEXPECTED_ERROR";
}

export function createWebhookDiagnostics() {
  const started = performance.now();
  let executionId = "unavailable";
  try { executionId = randomUUID(); } catch { /* Correlation failure cannot reject a webhook. */ }
  let stage: Stage = "configuration";
  function write(event: object, failure = false) {
    try {
      // Only locally constructed fields enter this record. Never pass an Error,
      // request, provider response, identifier, header or payload to the logger.
      const line = JSON.stringify({ execution_id: executionId, ...event });
      if (failure) console.error(line); else console.info(line);
    } catch { /* Logging failures must never affect responses or reconciliation. */ }
  }
  return {
    setStage(next: Stage) { stage = next; },
    async run<T>(next: Stage, operation: () => Promise<T>): Promise<T> {
      const previous = stage;
      stage = next;
      const result = await operation(); // Preserve the original rejection unchanged.
      stage = previous;
      return result;
    },
    failure(marker: Failure, error?: unknown) {
      write({ marker, stage, duration_ms: Math.max(0, Math.round(performance.now() - started)), error_code: marker === "MP_WEBHOOK_CONFIG_UNAVAILABLE" ? "WEBHOOK_SECRET_MISSING" : errorCode(error) }, true);
    },
    observeOrderGet(event: OrderGetDiagnostic) {
      stage = event.outcome === "response" ? "order_response_validation" : "order_get";
      write({ marker: "MP_WEBHOOK_ORDER_GET", outcome: event.outcome, duration_ms: event.durationMs, ...(event.outcome === "response" ? { http_status: event.status } : {}) });
    },
  };
}
