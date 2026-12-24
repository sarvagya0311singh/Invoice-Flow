"use client";

import { useState } from "react";
import { Field, SelectField } from "@/components/auth/form-parts";
import type { BillingType } from "@/db/schema/projects";

export function ProjectFields(props: {
  name?: string;
  billingType?: BillingType;
  /** The rate or fee as text, such as "1,500.00". */
  amount?: string;
}) {
  const [type, setType] = useState<BillingType>(props.billingType ?? "hourly");
  return (
    <>
      <Field
        label="Project name"
        name="name"
        defaultValue={props.name}
        maxLength={200}
        autoComplete="off"
      />
      <SelectField
        label="Billing"
        name="billingType"
        value={type}
        onChange={(event) => setType(event.target.value as BillingType)}
      >
        <option value="hourly">Hourly</option>
        <option value="fixed">Fixed fee</option>
      </SelectField>
      <Field
        label={type === "hourly" ? "Rate per hour (₹)" : "Fixed fee (₹)"}
        name="amount"
        defaultValue={props.amount}
        inputMode="decimal"
        autoComplete="off"
        hint="For example 1,500 or 1,500.50."
      />
    </>
  );
}
