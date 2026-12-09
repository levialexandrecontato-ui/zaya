import { validCpf } from "../checkout/validation";
import { normalizePhone } from "../notifications/phone";
export type Identifier = { kind: "cpf" | "email" | "phone"; value: string };
// CPF, e-mail ou WhatsApp em um único campo. Um número de 11 dígitos pode ser
// CPF ou celular: os dois candidatos são testados, CPF primeiro.
export function readIdentifiers(raw: unknown): Identifier[] {
  if (typeof raw !== "string" || raw.length > 254) return [];
  const value = raw.trim();
  if (value.includes("@")) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? [{ kind: "email", value: value.toLowerCase() }] : [];
  const digits = value.replace(/\D/g, ""), result: Identifier[] = [];
  if (digits.length === 11 && validCpf(digits)) result.push({ kind: "cpf", value: digits });
  const phone = normalizePhone(value);
  if (phone) result.push({ kind: "phone", value: phone });
  return result;
}
