/** ₹10 crore, the largest amount we accept. */
export const MAX_PAISE = 10_000_000_000;

// "1500", "1,50,000" (Indian) or "150,000" (Western). "1,50" is refused, because
// someone may mean 1.50 and we would read it as 150.
const RUPEES = /^(\d+|\d{1,2}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+)$/;

/**
 * "1,500.50" becomes 150050. Works on the digits as text, because decimal maths
 * is not exact in JavaScript. Returns null if the text is not a valid amount.
 */
export function parseRupees(text: string): number | null {
  const amount = /^₹?\s*([\d,]+)(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!amount || !RUPEES.test(amount[1])) return null;
  const rupees = amount[1].replaceAll(",", "").replace(/^0+(?=\d)/, "");
  if (rupees.length > 9) return null; // over ₹10 crore, and still an exact number
  const paise = Number(rupees + (amount[2] ?? "").padEnd(2, "0"));
  return paise <= MAX_PAISE ? paise : null;
}

/** 15000000 becomes "1,50,000.00". Use this to fill in a form field. */
export function paiseToText(paise: number): string {
  if (!Number.isSafeInteger(paise) || paise < 0) {
    throw new RangeError("Paise must be a whole number that is not negative");
  }
  const digits = String(paise).padStart(3, "0");
  // A comma before the last three digits, then before every two.
  const rupees = digits.slice(0, -2).replace(/\B(?=(?:\d{2})*\d{3}$)/g, ",");
  return `${rupees}.${digits.slice(-2)}`;
}

/** 15000000 becomes "₹1,50,000.00". */
export const formatPaise = (paise: number) => `₹${paiseToText(paise)}`;
