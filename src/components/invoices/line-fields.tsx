import { Field } from "@/components/auth/form-parts";

/** `id` keeps the fields apart when several of these forms are on one page. */
export function DescriptionField(props: { id: string; value?: string }) {
  return (
    <Field
      id={`description-${props.id}`}
      label="Description"
      name="description"
      defaultValue={props.value}
      maxLength={500}
      autoComplete="off"
    />
  );
}

export function LineFields(props: {
  id: string;
  description?: string;
  quantity?: string;
  unitPrice?: string;
}) {
  return (
    <>
      <DescriptionField id={props.id} value={props.description} />
      <Field
        id={`quantity-${props.id}`}
        label="Quantity"
        name="quantityMilli"
        defaultValue={props.quantity ?? "1"}
        inputMode="decimal"
        autoComplete="off"
        hint="For example 1 or 1.5."
      />
      <Field
        id={`price-${props.id}`}
        label="Price for one (₹)"
        name="unitPricePaise"
        defaultValue={props.unitPrice}
        inputMode="decimal"
        autoComplete="off"
        hint="For example 1,500 or 1,500.50."
      />
    </>
  );
}
