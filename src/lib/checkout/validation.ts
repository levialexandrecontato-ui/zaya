import { parsePhoneNumberFromString } from "libphonenumber-js";
import type { CardArtifact, CustomerInput } from "./types";
import { readCart, uuidPattern } from "../commerce/validation";
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
export function readCheckoutItems(value: unknown) {
  const parsed = readCart(value);
  if (!parsed || !Array.isArray(value)) return null;
  const result: (typeof parsed[number] & { addon_for?: string })[] = [];
  for (let i = 0; i < parsed.length; i++) {
    const source: unknown = value[i];
    if (!object(source) || Object.keys(source).some(k => !["product_id", "quantity", "builder_draft_id", "addon_for"].includes(k)) || (source.addon_for !== undefined && (typeof source.addon_for !== "string" || !uuidPattern.test(source.addon_for)))) return null;
    result.push({ ...parsed[i], ...(typeof source.addon_for === "string" ? { addon_for: source.addon_for } : {}) });
  }
  return result;
}
export function validCpf(value: string) {
  if (!/^\d{11}$/.test(value) || /^(\d)\1{10}$/.test(value)) return false;
  for (const size of [9, 10]) {
    const sum = [...value.slice(0, size)].reduce((s, n, i) => s + Number(n) * (size + 1 - i), 0);
    const check = (sum * 10) % 11;
    if ((check === 10 ? 0 : check) !== Number(value[size])) return false;
  }
  return true;
}
export function readCustomer(value: unknown): CustomerInput | null {
  if (!object(value) || Object.keys(value).some(k => !["full_name", "email", "phone_e164", "cpf", "address"].includes(k))) return null;
  if (["full_name", "email", "phone_e164", "cpf"].some(k => typeof value[k] !== "string")) return null;
  const full_name = String(value.full_name).trim(), email = String(value.email).trim().toLowerCase(), cpf = String(value.cpf).replace(/\D/g, "");
  const phone = parsePhoneNumberFromString(String(value.phone_e164), "BR");
  if (full_name.length < 3 || full_name.length > 200 || !full_name.includes(" ") || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !validCpf(cpf) || !phone?.isValid()) return null;
  const customer: CustomerInput = { full_name, email, cpf, phone_e164: phone.number };
  if (value.address !== undefined) {
    const a = value.address;
    if (!object(a) || Object.keys(a).some(k => !["postal_code", "street", "number", "complement", "neighborhood", "city", "state"].includes(k))) return null;
    const fields = ["postal_code", "street", "number", "complement", "neighborhood", "city", "state"] as const;
    if (fields.some(k => typeof a[k] !== "string" || String(a[k]).length > 200)) return null;
    const address = Object.fromEntries(fields.map(k => [k, String(a[k]).trim()])) as NonNullable<CustomerInput["address"]>;
    address.postal_code = address.postal_code.replace(/\D/g, "");
    if (!/^\d{8}$/.test(address.postal_code) || !/^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/.test(address.state) || [address.street, address.number, address.neighborhood, address.city].some(v => !v)) return null;
    customer.address = address;
  }
  return customer;
}
export function readCard(value: unknown): CardArtifact | null {
  if (!object(value) || Object.keys(value).some(k => !["token", "method", "type", "installments"].includes(k))) return null;
  if (typeof value.token !== "string" || !/^[a-zA-Z0-9_-]{16,200}$/.test(value.token) || typeof value.method !== "string" || !/^[a-zA-Z0-9_-]{1,60}$/.test(value.method) || !["credit_card", "debit_card"].includes(String(value.type)) || !Number.isInteger(value.installments) || Number(value.installments) < 1 || Number(value.installments) > 48) return null;
  return { token: value.token, method: value.method, type: value.type as CardArtifact["type"], installments: Number(value.installments) };
}
