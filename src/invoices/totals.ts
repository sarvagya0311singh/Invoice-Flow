import "server-only";
import { MAX_PAISE } from "@/lib/money";
import { UserFacingError } from "@/workspaces/errors";

// The only place that works out invoice amounts. It has no database access.
// The maths uses BigInt, because a rate times a quantity can be larger than a
// normal JavaScript number can hold exactly.

/** Exactly one quantity is set. The price is per hour or per unit. */
export type LineQuantity = {
  quantityMinutes: number | null;
  quantityMilli: number | null;
  unitPricePaise: number;
};

/** At most one discount is set. */
export type InvoiceTerms = {
  discountBps: number | null;
  discountFixedPaise: number | null;
  taxRateBps: number;
};

export type Totals = {
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  totalPaise: number;
};

const MINUTES_PER_HOUR = BigInt(60);
const MILLI_PER_UNIT = BigInt(1000);
const BPS_PER_WHOLE = BigInt(10_000);
const TWO = BigInt(2);

/** Divides and rounds to the nearest whole number. Exact halves go up. */
const divideHalfUp = (amount: bigint, by: bigint) =>
  (amount * TWO + by) / (by * TWO);

const shareOf = (amount: bigint, bps: number) =>
  divideHalfUp(amount * BigInt(bps), BPS_PER_WHOLE);

function toPaise(amount: bigint): number {
  const paise = Number(amount);
  if (!Number.isSafeInteger(paise)) {
    throw new UserFacingError("The amounts on this invoice are too large.");
  }
  return paise;
}

/** One line, rounded once. Can be too large to save: see lineAmount. */
export function roundedAmount(line: LineQuantity): number {
  const price = BigInt(line.unitPricePaise);
  if (line.quantityMinutes !== null && line.quantityMilli === null) {
    const amount = price * BigInt(line.quantityMinutes);
    return toPaise(divideHalfUp(amount, MINUTES_PER_HOUR));
  }
  if (line.quantityMilli !== null && line.quantityMinutes === null) {
    const amount = price * BigInt(line.quantityMilli);
    return toPaise(divideHalfUp(amount, MILLI_PER_UNIT));
  }
  throw new Error("A line needs exactly one quantity");
}

/** The amount to save on a line. Refuses more than ₹10 crore. */
export function lineAmount(line: LineQuantity): number {
  const amount = roundedAmount(line);
  if (amount > MAX_PAISE) {
    throw new UserFacingError("A line cannot be more than ₹10 crore.");
  }
  return amount;
}

/** Lines, subtotal, discount, tax on what is left, total. In that order. */
export function invoiceTotals(
  lines: LineQuantity[],
  terms: InvoiceTerms,
): Totals {
  if (terms.discountBps !== null && terms.discountFixedPaise !== null) {
    throw new Error("An invoice has at most one discount");
  }
  const subtotal = lines.reduce(
    (sum, line) => sum + BigInt(lineAmount(line)),
    BigInt(0),
  );
  const discount =
    terms.discountBps !== null
      ? shareOf(subtotal, terms.discountBps)
      : BigInt(terms.discountFixedPaise ?? 0);
  if (discount > subtotal) {
    throw new UserFacingError(
      "The discount is larger than the subtotal. Lower the discount first.",
    );
  }
  const tax = shareOf(subtotal - discount, terms.taxRateBps);
  const total = subtotal - discount + tax;
  if (total > BigInt(MAX_PAISE)) {
    throw new UserFacingError("An invoice cannot be more than ₹10 crore.");
  }
  return {
    subtotalPaise: toPaise(subtotal),
    discountPaise: toPaise(discount),
    taxPaise: toPaise(tax),
    totalPaise: toPaise(total),
  };
}
