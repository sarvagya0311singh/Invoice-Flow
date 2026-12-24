"use client";

import { useEffect, useState } from "react";
import { Field } from "@/components/auth/form-parts";
import { ActionForm } from "@/components/workspaces/action-form";
import { stopTimer } from "@/time/actions";

const DAY_IN_SECONDS = 24 * 60 * 60;
const two = (n: number) => String(n).padStart(2, "0");

/** The ticking clock is only a display. The database works out the real time. */
export function RunningTimer(props: {
  slug: string;
  timer: { id: string; projectName: string; note: string | null };
  startedAt: string;
  startedLabel: string;
}) {
  const { slug, timer, startedAt, startedLabel } = props;
  // Null until the page is running, so the server and browser agree at first.
  const [seconds, setSeconds] = useState<number | null>(null);

  useEffect(() => {
    const start = Date.parse(startedAt);
    const tick = () =>
      setSeconds(Math.max(0, Math.floor((Date.now() - start) / 1000)));
    const first = setTimeout(tick, 0);
    const interval = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(interval);
    };
  }, [startedAt]);

  const isOverlong = seconds !== null && seconds > DAY_IN_SECONDS;
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border p-3">
      <div className="min-w-0 wrap-anywhere">
        <p className="font-medium">
          {/* Hidden from screen readers, so they do not read every second. */}
          <span aria-hidden="true" className="mr-2 tabular-nums">
            {seconds === null
              ? "–:––:––"
              : `${Math.floor(seconds / 3600)}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`}
          </span>
          {timer.projectName}
        </p>
        <p className="text-sm text-muted-foreground">
          Started {startedLabel}
          {timer.note && `. ${timer.note}`}
        </p>
      </div>
      <ActionForm
        action={stopTimer.bind(null, slug, timer.id)}
        label="Stop timer"
        pendingLabel="Stopping…"
        variant="destructive"
        className="flex flex-wrap items-end gap-3"
      >
        {isOverlong && (
          <Field
            id="timer-duration"
            label="Time you really worked"
            name="duration"
            autoComplete="off"
            hint="This timer has run for more than 24 hours. For example 7h 30m."
          />
        )}
      </ActionForm>
    </div>
  );
}
