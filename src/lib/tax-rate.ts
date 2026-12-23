/** Basis points are hundredths of a percent, so 18.25% is 1825. */
export const MAX_TAX_RATE_BPS = 10_000;

/**
 * "18.25" becomes 1825. Works on the digits as text, because decimal maths is
 * not exact in JavaScript (18.15 * 100 is 1814.9999999999998).
 */
export function percentToBps(percent: string): number | null {
  const match = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(percent.trim());
  if (!match) return null;
  const [, whole, decimals = ""] = match;
  const bps = Number(whole + decimals.padEnd(2, "0"));
  return bps <= MAX_TAX_RATE_BPS ? bps : null;
}

/** 1825 becomes "18.25", 1850 becomes "18.5" and 1800 becomes "18". */
export function bpsToPercent(bps: number): string {
  const digits = String(bps).padStart(3, "0");
  const decimals = digits.slice(-2).replace(/0+$/, "");
  return digits.slice(0, -2) + (decimals && `.${decimals}`);
}
