"use client";

import { useState } from "react";
import { Field, SelectField } from "@/components/auth/form-parts";
import type { BillingType } from "@/db/schema/projects";

export type ProjectOption = {
  id: string;
  name: string;
  clientName: string;
  billingType: BillingType;
};

export function EntryFields(props: {
  projects: ProjectOption[];
  /** Today in the workspace's time zone, such as "2026-12-24". */
  today: string;
  entry?: {
    projectId: string;
    workDate: string;
    duration: string;
    note: string | null;
    billable: boolean;
  };
}) {
  const { projects, today, entry } = props;
  const [projectId, setProjectId] = useState(
    entry?.projectId ?? projects[0]?.id,
  );
  const [wantsBillable, setWantsBillable] = useState(entry?.billable ?? true);
  const isFixed =
    projects.find((p) => p.id === projectId)?.billingType === "fixed";

  function chooseProject(id: string) {
    setProjectId(id);
    // Hourly work is usually billable, so tick the box for the new project.
    setWantsBillable(true);
  }

  return (
    <>
      <SelectField
        label="Project"
        name="projectId"
        value={projectId}
        onChange={(event) => chooseProject(event.target.value)}
      >
        {projects.map((project) => (
          <option key={project.id} value={project.id}>
            {project.name} ({project.clientName})
          </option>
        ))}
      </SelectField>
      <Field
        label="Date"
        name="workDate"
        type="date"
        defaultValue={entry?.workDate ?? today}
        max={today}
      />
      <Field
        label="Duration"
        name="durationMinutes"
        defaultValue={entry?.duration}
        autoComplete="off"
        hint="For example 1:30, 1h 30m, 90m or 1.5h."
      />
      <Field
        label="Note (optional)"
        name="note"
        defaultValue={entry?.note ?? ""}
        required={false}
        maxLength={500}
        autoComplete="off"
      />
      <div className="flex flex-col gap-1">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            name="billable"
            checked={wantsBillable && !isFixed}
            disabled={isFixed}
            onChange={(event) => setWantsBillable(event.target.checked)}
            aria-describedby={isFixed ? "billable-hint" : undefined}
            className="size-4 accent-primary"
          />
          Billable
        </label>
        {isFixed && (
          <p id="billable-hint" className="text-xs text-muted-foreground">
            Time on a fixed-fee project is not billed by the hour.
          </p>
        )}
      </div>
    </>
  );
}
