import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TextLink } from "@/components/auth/form-parts";
import { Detail } from "@/components/lists/list-parts";
import { EntryFields } from "@/components/time/entry-fields";
import { ActionForm } from "@/components/workspaces/action-form";
import { formatDate } from "@/lib/dates";
import { formatDuration } from "@/lib/duration";
import { deleteEntry, updateEntry } from "@/time/actions";
import { getEntry } from "@/time/queries";
import { requireWorkspace } from "@/workspaces/access";
import { parsePageId } from "@/workspaces/run-action";

export const metadata: Metadata = { title: "Time entry" };

export default async function TimeEntryPage(
  props: PageProps<"/w/[slug]/time/[id]">,
) {
  const { slug, id } = await props.params;
  const access = await requireWorkspace(slug);
  const found = await getEntry(access, parsePageId(id));
  if (!found) notFound();
  const { entry, personName, projects, today } = found;
  const base = `/w/${access.workspace.slug}/time`;
  return (
    <>
      <div>
        <h1 className="text-xl font-semibold">Time entry</h1>
        {personName && (
          <p className="text-sm wrap-anywhere">Logged by {personName}</p>
        )}
      </div>
      {entry.canChange ? (
        <>
          <ActionForm
            action={updateEntry.bind(null, access.workspace.slug, entry.id)}
            label="Save time"
            pendingLabel="Saving…"
            keepValues
            className="flex max-w-md flex-col gap-5"
          >
            <EntryFields
              projects={projects}
              today={today}
              entry={{
                ...entry,
                duration: formatDuration(entry.durationMinutes),
              }}
            />
          </ActionForm>
          <section className="border-t pt-6">
            {entry.wasOnInvoice ? (
              <p className="text-sm">
                This time was on an invoice that is now void, so it can be
                changed but not deleted.
              </p>
            ) : (
              <ActionForm
                action={deleteEntry.bind(null, access.workspace.slug, entry.id)}
                label="Delete time"
                pendingLabel="Deleting…"
                variant="destructive"
                confirm="Delete this time entry? You cannot undo this."
              />
            )}
          </section>
        </>
      ) : (
        <>
          <p className="text-sm">
            {entry.isRunning
              ? "This timer is still running. Stop it before changing it."
              : entry.isOnInvoice
                ? "This time is on an invoice, so it cannot be changed."
                : "This entry is read-only, because its project is archived or you are no longer on it."}
          </p>
          <dl className="flex flex-col gap-3">
            <Detail label="Project">
              {entry.projectName} ({entry.clientName})
            </Detail>
            <Detail label="Date">{formatDate(entry.workDate)}</Detail>
            {!entry.isRunning && (
              <Detail label="Duration">
                {formatDuration(entry.durationMinutes)}
              </Detail>
            )}
            <Detail label="Billable">{entry.billable ? "Yes" : "No"}</Detail>
            {entry.note && <Detail label="Note">{entry.note}</Detail>}
          </dl>
        </>
      )}
      <TextLink href={personName ? `${base}/team` : base}>
        {personName ? "Back to team time" : "Back to my time"}
      </TextLink>
    </>
  );
}
