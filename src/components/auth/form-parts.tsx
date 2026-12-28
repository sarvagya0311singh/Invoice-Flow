import Link from "next/link";
import type { ComponentProps } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MIN_PASSWORD_LENGTH } from "@/lib/password";

export function Field({
  label,
  hint,
  name,
  ...input
}: ComponentProps<"input"> & { label: string; name: string; hint?: string }) {
  // Pass an id when another form on the page has a field with the same name.
  const id = input.id ?? name;
  const hintId = `${id}-hint`;
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={name}
        required
        aria-describedby={hint ? hintId : undefined}
        {...input}
      />
      {hint && (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}

export function AddressField(props: {
  defaultValue?: string;
  required?: boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="address">
        {props.required ? "Address" : "Address (optional)"}
      </Label>
      <Textarea
        id="address"
        name="address"
        maxLength={500}
        rows={4}
        {...props}
      />
    </div>
  );
}

export function GstinField(props: { defaultValue?: string; hint: string }) {
  return (
    <Field
      label="GSTIN (optional)"
      name="gstin"
      required={false}
      autoComplete="off"
      className="uppercase"
      {...props}
    />
  );
}

export function SelectField({
  label,
  name,
  children,
  ...select
}: ComponentProps<"select"> & { label: string; name: string }) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={select.id ?? name}>{label}</Label>
      <select
        id={name}
        name={name}
        className="h-8 w-full rounded-lg border border-input bg-background px-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
        {...select}
      >
        {children}
      </select>
    </div>
  );
}

export function EmailField() {
  return <Field label="Email" name="email" type="email" autoComplete="email" />;
}

export function NewPasswordField({ label }: { label: string }) {
  return (
    <Field
      label={label}
      name="password"
      type="password"
      autoComplete="new-password"
      minLength={MIN_PASSWORD_LENGTH}
      maxLength={128}
      hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
    />
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Alert variant="destructive">
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}

export function SubmitButton(props: {
  pending: boolean;
  label: string;
  pendingLabel: string;
}) {
  return (
    <Button type="submit" size="lg" disabled={props.pending}>
      {props.pending ? props.pendingLabel : props.label}
    </Button>
  );
}

export function TextLink(props: ComponentProps<typeof Link>) {
  return (
    <Link
      className="text-sm font-medium underline underline-offset-4"
      {...props}
    />
  );
}
