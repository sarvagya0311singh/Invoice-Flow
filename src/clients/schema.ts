import { z } from "zod";
import {
  optionalAddress,
  optionalGstin,
  requiredText,
} from "@/lib/form-fields";

export const clientFormSchema = z.object({
  name: requiredText("client name", 200),
  billingEmail: z
    .string("Enter a billing email.")
    .trim()
    .max(254, "Use 254 characters or fewer for the email.")
    .pipe(z.email("Enter a valid billing email.")),
  address: optionalAddress,
  gstin: optionalGstin,
});

export type ClientInput = z.output<typeof clientFormSchema>;
