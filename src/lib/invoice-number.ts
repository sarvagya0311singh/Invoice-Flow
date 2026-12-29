/** The longest invoice number GST rules allow. */
export const MAX_NUMBER_LENGTH = 16;

/** India's financial year starts on 1 April. "2027-03-31" is in "26-27". */
export function financialYear(date: string): string {
  const [year, month] = date.split("-").map(Number);
  const start = month >= 4 ? year : year - 1;
  const short = (value: number) => String(value % 100).padStart(2, "0");
  return `${short(start)}-${short(start + 1)}`;
}

/** Such as "INV/26-27/0001". Returns null if it would be too long. */
export function formatInvoiceNumber(
  prefix: string,
  year: string,
  value: number,
): string | null {
  const number = `${prefix}/${year}/${String(value).padStart(4, "0")}`;
  return number.length <= MAX_NUMBER_LENGTH ? number : null;
}
