"use client";

import { useState } from "react";
import { Field, SelectField } from "@/components/auth/form-parts";
import type { DiscountType } from "@/invoices/schema";

export function DiscountFields(props: {
  type: DiscountType;
  /** The percentage or amount as text, such as "10" or "1,500.00". */
  value: string;
}) {
  const [type, setType] = useState<DiscountType>(props.type);
  return (
    <>
      <SelectField
        label="Discount"
        name="discountType"
        value={type}
        onChange={(event) => setType(event.target.value as DiscountType)}
      >
        <option value="none">No discount</option>
        <option value="percent">Percentage</option>
        <option value="fixed">Fixed amount</option>
      </SelectField>
      {type !== "none" && (
        <Field
          // A new field for each type, so 10% never turns into ₹10.
          key={type}
          label={type === "percent" ? "Discount (%)" : "Discount (₹)"}
          name="discountValue"
          defaultValue={type === props.type ? props.value : ""}
          inputMode="decimal"
          autoComplete="off"
          hint={
            type === "percent"
              ? "For example 10 or 12.5."
              : "For example 1,500 or 1,500.50."
          }
        />
      )}
    </>
  );
}
