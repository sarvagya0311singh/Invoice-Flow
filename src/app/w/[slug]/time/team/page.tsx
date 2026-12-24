import type { Metadata } from "next";
import { Field, SelectField, TextLink } from "@/components/auth/form-parts";
import { EmptyState, Pagination } from "@/components/lists/list-parts";
import { EntryRow } from "@/components/time/entry-row";
import { Button } from "@/components/ui/button";
import { ActionForm } from "@/components/workspaces/action-form";
import { formatDate } from "@/lib/dates";
import { formatDuration } from "@/lib/duration";
import { parsePage } from "@/lib/list-params";
import { stopTimer } from "@/time/actions";
import { getTeamTime } from "@/time/queries";
import { parseTeamFilters, teamHref } from "@/time/team-filters";
import { requireWorkspacePage } from "@/workspaces/access";

export const metadata: Metadata = { title: "Team time" };

export default async function TeamTimePage(
  props: PageProps<"/w/[slug]/time/team">,
) {
  const access = await requireWorkspacePage(
    (await props.params).slug,
    "time:manage",
  );
  const searchParams = await props.searchParams;
  const filters = parseTeamFilters(searchParams);
  const page = parsePage(searchParams.page);
  const data = await getTeamTime(access, filters, page);
  const { totals, finished, running, people, projects } = data;
  const { slug } = access.workspace;
  const base = `/w/${slug}/time`;
  const nameOf = (userId: string) => {
    const person = people.get(userId);
    if (!person) return "Unknown person";
    return person.hasLeft ? `${person.name} (left)` : person.name;
  };
  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-xl font-semibold">Team time</h1>
        <TextLink href={base}>My time</TextLink>
      </div>

      {/* A plain form: the filters go in the address, so they can be shared. */}
      <form
        action={`${base}/team`}
        className="grid items-end gap-4 rounded-lg border p-3 sm:grid-cols-2"
      >
        <SelectField
          label="Person"
          name="person"
          defaultValue={filters.userId ?? ""}
        >
          <option value="">Everyone</option>
          {[...people.keys()].map((id) => (
            <option key={id} value={id}>
              {nameOf(id)}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Project"
          name="project"
          defaultValue={filters.projectId ?? ""}
        >
          <option value="">All projects</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </SelectField>
        <Field
          label="From"
          name="from"
          type="date"
          required={false}
          defaultValue={filters.from ?? ""}
        />
        <Field
          label="To"
          name="to"
          type="date"
          required={false}
          defaultValue={filters.to ?? ""}
        />
        <SelectField
          label="Billable"
          name="billable"
          defaultValue={
            filters.billable === null ? "" : filters.billable ? "yes" : "no"
          }
        >
          <option value="">All time</option>
          <option value="yes">Billable</option>
          <option value="no">Not billable</option>
        </SelectField>
        <div className="flex items-center gap-4">
          <Button type="submit">Filter</Button>
          <TextLink href={`${base}/team`}>Clear</TextLink>
        </div>
      </form>

      {running.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">Running now</h2>
          <ul className="divide-y rounded-lg border">
            {running.map((timer) => (
              <li
                key={timer.id}
                className="flex flex-wrap items-start justify-between gap-3 p-3"
              >
                <div className="min-w-0 wrap-anywhere">
                  <p className="font-medium">
                    {nameOf(timer.userId)}, {formatDuration(timer.minutes)}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {timer.projectName}, {timer.clientName}
                  </p>
                  {timer.note && (
                    <p className="text-sm whitespace-pre-line">{timer.note}</p>
                  )}
                </div>
                <ActionForm
                  action={stopTimer.bind(null, slug, timer.id)}
                  label="Stop timer"
                  accessibleLabel={`Stop timer for ${nameOf(timer.userId)}`}
                  pendingLabel="Stopping…"
                  variant="outline"
                  className="flex flex-wrap items-end gap-3"
                >
                  {timer.isOverlong && (
                    <Field
                      id={`duration-${timer.id}`}
                      label="Time really worked"
                      name="duration"
                      autoComplete="off"
                      hint="It has run for more than 24 hours. For example 7h 30m."
                    />
                  )}
                </ActionForm>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">Finished time</h2>
        <p>
          Total:{" "}
          <span className="font-medium">{formatDuration(totals.total)}</span> (
          {formatDuration(totals.billable)} billable)
        </p>
        {finished.items.length > 0 ? (
          <ul className="divide-y rounded-lg border">
            {finished.items.map((entry) => (
              <EntryRow
                key={entry.id}
                href={`${base}/${entry.id}`}
                entry={entry}
                details={`${nameOf(entry.userId)}, ${formatDate(entry.workDate)}`}
              />
            ))}
          </ul>
        ) : page > 1 ? (
          <EmptyState title="There is nothing on this page" />
        ) : (
          <EmptyState title="No finished time found">
            <p className="text-sm text-muted-foreground">
              Time appears here once someone stops a timer or adds time. If you
              are using filters, try clearing them.
            </p>
          </EmptyState>
        )}
        <Pagination
          page={page}
          hasMore={finished.hasMore}
          hrefFor={(next) => teamHref(`${base}/team`, filters, next)}
        />
      </section>
    </>
  );
}
