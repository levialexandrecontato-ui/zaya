export function decimalCents(value: unknown): bigint {
  if (typeof value !== "string" || !/^\d{1,13}(?:\.\d{1,2})?$/.test(value)) throw new Error("MP_INVALID_AMOUNT");
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, "0"));
}
export function centsDecimal(value: bigint): string {
  if (value <= BigInt(0) || value > BigInt("1000000000000000")) throw new Error("MP_INVALID_AMOUNT");
  return `${value / BigInt(100)}.${String(value % BigInt(100)).padStart(2, "0")}`;
}
