import { AddressField, Field, GstinField } from "@/components/auth/form-parts";
import type { ClientInput } from "@/clients/schema";

export function ClientFields({ client }: { client?: ClientInput }) {
  return (
    <>
      <Field
        label="Client name"
        name="name"
        defaultValue={client?.name}
        maxLength={200}
        autoComplete="off"
      />
      <Field
        label="Billing email"
        name="billingEmail"
        type="email"
        defaultValue={client?.billingEmail}
        maxLength={254}
        autoComplete="off"
        hint="Invoices will be sent here."
      />
      <AddressField defaultValue={client?.address ?? ""} />
      <GstinField
        defaultValue={client?.gstin ?? ""}
        hint="15 characters. Leave empty if the client is not registered for GST."
      />
    </>
  );
}
