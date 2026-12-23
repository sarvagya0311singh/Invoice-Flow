import Link from "next/link";
import type { ComponentProps } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MIN_PASSWORD_LENGTH } from "@/lib/password";

export function Field({
  label,
  hint,
  name,
  ...input
}: ComponentProps<"input"> & { label: string; name: string; hint?: string }) {
  const hintId = `${name}-hint`;
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={name}>{label}</Label>
      <Input
        id={name}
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
