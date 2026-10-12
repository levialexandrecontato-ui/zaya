import type { CartItem } from "./types";
export const uuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T12:00:00Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0,10) === value;
}
export function readCart(value: unknown): CartItem[] | null {
  if (!Array.isArray(value) || value.length > 20) return null;
  const result: CartItem[] = [];
  for (const row of value) {
    if (!row || typeof row !== "object" || !uuidPattern.test(row.product_id) || !Number.isInteger(row.quantity) || row.quantity < 1 || row.quantity > 99 || result.some(i => i.product_id === row.product_id)) return null;
    if(row.builder_draft_id!==undefined && (typeof row.builder_draft_id!=="string" || !uuidPattern.test(row.builder_draft_id)))return null;
    result.push({ product_id: row.product_id, quantity: row.quantity,...(row.builder_draft_id?{builder_draft_id:row.builder_draft_id}:{}) });
  }
  return result;
}
