import type { Metadata } from "next";
import { TextLink } from "@/components/auth/form-parts";
import { EmptyState } from "@/components/lists/list-parts";
import { EntryFields } from "@/components/time/entry-fields";
import { EntryRow } from "@/components/time/entry-row";
import { ActionForm } from "@/components/workspaces/action-form";
import { addDays, formatDate, mondayOf, parseDate } from "@/lib/dates";
import { formatDuration } from "@/lib/duration";
import { createEntry } from "@/time/actions";
import { getWeek } from "@/time/queries";
import { requireWorkspace } from "@/workspaces/access";
import { can } from "@/workspaces/permissions";

export const metadata: Metadata = { title: "My time" };

const sum = (entries: { durationMinutes: number }[]) =>
  entries.reduce((total, entry) => total + entry.durationMinutes, 0);

export default async function TimePage(props: PageProps<"/w/[slug]/time">) {
  const access = await requireWorkspace((await props.params).slug);
  const wanted = parseDate((await props.searchParams).week);
  const { today, monday, entries, projects } = await getWeek(access, (today) =>
    mondayOf(wanted ?? today),
  );
  const base = `/w/${access.workspace.slug}/time`;
  const isPast = monday < mondayOf(today);
  const days = [...new Set(entries.map((entry) => entry.workDate))];
  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-xl font-semibold">My time</h1>
        {can(access.role, "time:manage") && (
          <TextLink href={`${base}/team`}>Team time</TextLink>
        )}
      </div>
      <section className="flex flex-col gap-4">
        <h2 className="font-semibold">
          {formatDate(monday)} to {formatDate(addDays(monday, 6))}
        </h2>
        <nav aria-label="Weeks" className="flex flex-wrap gap-4 text-sm">
          <TextLink href={`${base}?week=${addDays(monday, -7)}`}>
            Previous week
          </TextLink>
          {isPast && (
            <>
              <TextLink href={`${base}?week=${addDays(monday, 7)}`}>
                Next week
              </TextLink>
              <TextLink href={base}>This week</TextLink>
            </>
          )}
        </nav>
        {entries.length === 0 ? (
          <EmptyState title="No time this week">
            <p className="text-sm text-muted-foreground">
              {projects.length > 0
                ? "Start the timer above, or add time below."
                : can(access.role, "projects:manage")
                  ? "Add a project first, then you can log time on it."
                  : "You can log time once an owner or admin assigns you to a project."}
            </p>
          </EmptyState>
        ) : (
          <>
            <p>
              Week total:{" "}
              <span className="font-medium">
                {formatDuration(sum(entries))}
              </span>{" "}
              ({formatDuration(sum(entries.filter((e) => e.billable)))}{" "}
              billable)
            </p>
            {days.map((day) => {
              const dayEntries = entries.filter((e) => e.workDate === day);
              return (
                <section key={day} className="flex flex-col gap-2">
                  <h3 className="flex justify-between gap-4 text-sm font-medium">
                    <span>{formatDate(day)}</span>
                    <span>{formatDuration(sum(dayEntries))}</span>
                  </h3>
                  <ul className="divide-y rounded-lg border">
                    {dayEntries.map((entry) => (
                      <EntryRow
                        key={entry.id}
                        href={`${base}/${entry.id}`}
                        entry={entry}
                      />
                    ))}
                  </ul>
                </section>
              );
            })}
          </>
        )}
      </section>
      {projects.length > 0 && (
        <section className="flex flex-col gap-4 border-t pt-6">
          <h2 className="font-semibold">Add time</h2>
          <ActionForm
            action={createEntry.bind(null, access.workspace.slug)}
            label="Add time"
            pendingLabel="Adding…"
            className="flex max-w-md flex-col gap-5"
          >
            <EntryFields projects={projects} today={today} />
          </ActionForm>
        </section>
      )}
    </>
  );
}
