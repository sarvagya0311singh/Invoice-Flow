import { z } from "zod";
import type { workspaceSettings } from "@/db/schema/workspace-settings";
import {
  optionalGstin,
  requiredAddress,
  requiredText,
} from "@/lib/form-fields";
import { percentToBps } from "@/lib/tax-rate";
import { TIME_ZONES } from "./time-zones";

export type Settings = Omit<
  typeof workspaceSettings.$inferSelect,
  "workspaceId" | "createdAt" | "updatedAt"
>;

/** Shown until someone saves the settings for the first time. */
export const DEFAULT_SETTINGS: Settings = {
  legalName: "",
  address: "",
  gstin: null,
  timeZone: "Asia/Kolkata",
  invoicePrefix: "INV",
  defaultTaxLabel: "GST",
  defaultTaxRateBps: 0,
  paymentTermsDays: 15,
};

/** Checks the form and turns its text into the values we store. */
export const settingsFormSchema = z.object({
  legalName: requiredText("legal name", 200),
  address: requiredAddress,
  gstin: optionalGstin,
  timeZone: z.enum(TIME_ZONES, "Choose a time zone from the list."),
  invoicePrefix: z
    .string("Enter an invoice prefix.")
    .trim()
    .toUpperCase()
    .regex(
      /^[A-Z0-9]{1,4}$/,
      "Use 1 to 4 letters or digits for the invoice prefix.",
    ),
  defaultTaxLabel: requiredText("tax name", 30),
  defaultTaxRateBps: z
    .string("Enter a tax rate.")
    .transform(percentToBps)
    .pipe(
      z.number(
        "Enter a tax rate from 0 to 100, with at most 2 decimal places.",
      ),
    ),
  paymentTermsDays: z
    .string("Enter the payment terms.")
    .trim()
    .regex(/^\d{1,3}$/, "Enter payment terms from 0 to 365 days.")
    .transform(Number)
    .pipe(z.number().max(365, "Enter payment terms from 0 to 365 days.")),
});
