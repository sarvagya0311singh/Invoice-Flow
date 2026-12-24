import { z } from "zod";
import { GSTIN_PATTERN } from "./gstin";

// Rules shared by several forms. The database has matching CHECK constraints.

export const requiredText = (name: string, max: number) =>
  z
    .string(`Enter the ${name}.`)
    .trim()
    .min(1, `Enter the ${name}.`)
    .max(max, `Use ${max} characters or fewer for the ${name}.`);

/** Browsers send line breaks as \r\n. Store them as \n. */
const multiline = (name: string) =>
  z
    .string(`Enter the ${name}.`)
    .transform((text) => text.replace(/\r\n?/g, "\n").trim());

export const requiredAddress = multiline("address").pipe(
  requiredText("address", 500),
);

/** Empty becomes null. */
export const optionalText = (name: string, max: number) =>
  multiline(name)
    .transform((text) => text || null)
    .pipe(requiredText(name, max).nullable());

export const optionalAddress = optionalText("address", 500);

/** Empty becomes null. Spaces and small letters are tidied up. */
export const optionalGstin = z
  .string("Enter a GSTIN, or leave it empty.")
  .transform((text) => text.replace(/\s/g, "").toUpperCase() || null)
  .pipe(
    z
      .string()
      .regex(
        new RegExp(GSTIN_PATTERN),
        "Enter a valid 15-character GSTIN, or leave it empty.",
      )
      .nullable(),
  );
