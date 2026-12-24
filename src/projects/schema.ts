import { z } from "zod";
import { BILLING_TYPES, type BillingType } from "@/db/schema/projects";
import { requiredText } from "@/lib/form-fields";
import { parseRupees } from "@/lib/money";

export const BILLING_LABELS: Record<BillingType, string> = {
  hourly: "Hourly",
  fixed: "Fixed fee",
};

const amount = z
  .string("Enter an amount.")
  .transform(parseRupees)
  .pipe(
    z
      .number("Enter an amount such as 1,500.50, up to ₹10 crore.")
      .positive("Enter an amount above zero."),
  );

/** The form has one amount. The billing type decides which column it goes in. */
export const projectFormSchema = z
  .object({
    name: requiredText("project name", 200),
    billingType: z.enum(BILLING_TYPES, "Choose hourly or fixed fee."),
    amount,
  })
  .transform(({ name, billingType, amount }) => ({
    name,
    billingType,
    ratePaise: billingType === "hourly" ? amount : null,
    fixedFeePaise: billingType === "fixed" ? amount : null,
  }));

export type ProjectInput = z.output<typeof projectFormSchema>;
