/** The largest quantity on a line typed by hand, in thousandths. */
export const MAX_QUANTITY_MILLI = 999_999_999;

/**
 * "1.5" becomes 1500 thousandths. Works on the digits as text, because decimal
 * maths is not exact in JavaScript. Returns null if it is not a valid quantity.
 */
export function parseQuantity(text: string): number | null {
  const match = /^(\d{1,6})(?:\.(\d{1,3}))?$/.exec(text.trim());
  if (!match) return null;
  const milli = Number(match[1] + (match[2] ?? "").padEnd(3, "0"));
  return milli > 0 ? milli : null;
}

/** 1500 becomes "1.5" and 2000 becomes "2". */
export function formatQuantity(milli: number): string {
  const digits = String(milli).padStart(4, "0");
  const decimals = digits.slice(-3).replace(/0+$/, "");
  return digits.slice(0, -3) + (decimals && `.${decimals}`);
}
