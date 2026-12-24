"use client";

import {
  Fragment,
  useState,
  useTransition,
  type ReactNode,
  type SubmitEvent,
} from "react";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/workspaces/run-action";

/** A form that calls a server action and shows its progress and result. */
export function ActionForm(props: {
  action: (data: FormData) => Promise<ActionResult>;
  label: string;
  pendingLabel: string;
  /** Read out by screen readers when the label alone is not clear. */
  accessibleLabel?: string;
  variant?: "default" | "outline" | "destructive";
  /** Ask this question before continuing. */
  confirm?: string;
  /** Keep what was typed after a successful save, instead of clearing it. */
  keepValues?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  const [version, setVersion] = useState(0);

  function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (props.confirm && !window.confirm(props.confirm)) return;
    const data = new FormData(event.currentTarget);
    setResult(null);
    startTransition(async () => {
      const next = await props.action(data);
      // Nothing comes back when the action redirects.
      if (!next) return;
      setResult(next);
      // A new key rebuilds the fields, which also resets any state inside them.
      if ("success" in next && !props.keepValues) setVersion((v) => v + 1);
    });
  }

  return (
    <form method="post" onSubmit={onSubmit} className={props.className}>
      <Fragment key={version}>{props.children}</Fragment>
      <Button
        type="submit"
        variant={props.variant}
        disabled={pending}
        aria-label={pending ? undefined : props.accessibleLabel}
      >
        {pending ? props.pendingLabel : props.label}
      </Button>
      <div aria-live="polite" className="basis-full text-sm empty:hidden">
        {result &&
          ("error" in result ? (
            <p className="text-destructive">{result.error}</p>
          ) : (
            <p>{result.success}</p>
          ))}
      </div>
    </form>
  );
}
