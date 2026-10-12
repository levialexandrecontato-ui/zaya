import { parsePhoneNumberWithError } from "libphonenumber-js/max";

export function normalizePhone(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 50 || !/^[+() .\-\d]+$/.test(value.trim())) return null;
  try {
    const phone = parsePhoneNumberWithError(value.trim(), { defaultCountry: "BR", extract: false });
    return phone.isValid() && !phone.ext ? phone.number : null;
  } catch { return null; }
}
export function maskPhone(value: string | null) { return value ? `••• ${value.slice(-4)}` : "Não informado"; }
export function whatsappLink(value: unknown) {
  const phone = normalizePhone(value);
  return phone ? `https://wa.me/${phone.slice(1)}` : null;
}
export function notificationRecipients(enabled: unknown, first: unknown, second: unknown) {
  if (typeof enabled !== "boolean") return null;
  const phone1 = first === "" || first === null ? null : normalizePhone(first);
  const phone2 = second === "" || second === null ? null : normalizePhone(second);
  if ((first !== "" && first !== null && !phone1) || (second !== "" && second !== null && !phone2) || (enabled && !phone1) || (phone2 && (!phone1 || phone2 === phone1))) return null;
  return { enabled, phone1, phone2 };
}
