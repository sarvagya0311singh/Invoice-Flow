import { z } from "zod";
import { parseDate } from "@/lib/dates";
import { optionalText, requiredText } from "@/lib/form-fields";
import { parseRupees } from "@/lib/money";
import { parseQuantity } from "@/lib/quantity";
import { percentToBps } from "@/lib/tax-rate";
import { settingsFormSchema } from "@/settings/schema";

const description = requiredText("description", 500);

export const lineFormSchema = z.object({
  description,
  quantityMilli: z
    .string("Enter a quantity.")
    .transform(parseQuantity)
    .pipe(
      z.number(
        "Enter a quantity above zero such as 1 or 1.5, with at most 3 decimal places.",
      ),
    ),
  unitPricePaise: z
    .string("Enter a price.")
    .transform(parseRupees)
    .pipe(z.number("Enter a price such as 1,500.50, up to ₹10 crore.")),
});

export const lineDescriptionSchema = z.object({ description });

export const DISCOUNT_TYPES = ["none", "percent", "fixed"] as const;
export type DiscountType = (typeof DISCOUNT_TYPES)[number];

const settings = settingsFormSchema.shape;

export const detailsFormSchema = z
  .object({
    discountType: z.enum(DISCOUNT_TYPES, "Choose a type of discount."),
    // Not sent when there is no discount.
    discountValue: z.string().optional().default(""),
    taxLabel: settings.defaultTaxLabel,
    taxRateBps: settings.defaultTaxRateBps,
    paymentTermsDays: settings.paymentTermsDays,
    notes: optionalText("notes", 1000),
  })
  .transform(({ discountType, discountValue, ...details }, ctx) => {
    const discountBps =
      discountType === "percent" ? percentToBps(discountValue) : null;
    const discountFixedPaise =
      discountType === "fixed" ? parseRupees(discountValue) : null;
    if (
      discountType !== "none" &&
      discountBps === null &&
      discountFixedPaise === null
    ) {
      ctx.addIssue({
        code: "custom",
        message:
          discountType === "percent"
            ? "Enter a discount from 0 to 100, with at most 2 decimal places."
            : "Enter a discount such as 1,500.50, up to ₹10 crore.",
      });
      return z.NEVER;
    }
    return { ...details, discountBps, discountFixedPaise };
  });

/**
 * One ticked project: its id, and the minutes and paise shown next to it. The
 * server compares those with its own figures, and never uses them as amounts.
 */
const tickedProject = z.string().transform((text, ctx) => {
  const [projectId = "", minutes = "", amountPaise = ""] = text.split(":");
  const isNumber = (value: string) => /^\d{1,15}$/.test(value);
  if (
    !z.uuid().safeParse(projectId).success ||
    !isNumber(minutes) ||
    !isNumber(amountPaise)
  ) {
    ctx.addIssue({
      code: "custom",
      message: "Something is wrong with that request.",
    });
    return z.NEVER;
  }
  return {
    projectId,
    minutes: Number(minutes),
    amountPaise: Number(amountPaise),
  };
});

export const tickedProjectValue = (project: {
  id: string;
  minutes: number;
  amountPaise: number;
}) => `${project.id}:${project.minutes}:${project.amountPaise}`;

export const timeFormSchema = z.object({
  upTo: z
    .string("Enter a valid date.")
    .transform(parseDate)
    .pipe(z.string("Enter a valid date.")),
  projects: z
    .array(tickedProject)
    .min(1, "Choose at least one project.")
    .max(1000, "Choose fewer projects."),
});

export const totalSchema = z
  .number("Something is wrong with that request.")
  .int("Something is wrong with that request.");

export const voidFormSchema = z.object({
  reason: requiredText("reason", 500),
});

export type LineInput = z.output<typeof lineFormSchema>;
export type DetailsInput = z.output<typeof detailsFormSchema>;
export type TimeInput = z.output<typeof timeFormSchema>;
