import { Field } from "@/components/auth/form-parts";
import { Button } from "@/components/ui/button";
import { ActionForm } from "@/components/workspaces/action-form";
import { addUnbilledTime } from "@/invoices/actions";
import { tickedProjectValue } from "@/invoices/schema";
import { getUnbilledTime } from "@/invoices/unbilled-time";
import { formatDate } from "@/lib/dates";
import { formatDuration } from "@/lib/duration";
import { formatPaise } from "@/lib/money";
import type { WorkspaceAccess } from "@/workspaces/access";

/** Choose projects whose tracked time goes on this draft. */
export async function UnbilledTime(props: {
  access: WorkspaceAccess;
  invoiceId: string;
  /** From the address. Null means today. */
  wantedDate: string | null;
}) {
  const { access, invoiceId, wantedDate } = props;
  const { slug } = access.workspace;
  const { upTo, projects } = await getUnbilledTime(
    access,
    invoiceId,
    wantedDate,
  );
  return (
    <section className="flex flex-col gap-4 border-t pt-6">
      <div className="flex flex-col gap-1">
        <h2 className="font-semibold">Add unbilled time</h2>
        <p className="text-sm text-muted-foreground">
          Finished, billable time that is not on another invoice. Running timers
          are not included.
        </p>
      </div>
      {/* A plain form: the date goes in the address. */}
      <form
        action={`/w/${slug}/invoices/${invoiceId}`}
        className="flex flex-wrap items-end gap-3"
      >
        <Field
          id="time-up-to"
          label="Up to and including"
          name="upTo"
          type="date"
          defaultValue={upTo}
        />
        <Button type="submit" variant="outline">
          Show time
        </Button>
      </form>
      {projects.length === 0 ? (
        <p className="text-sm">
          There is no unbilled time up to {formatDate(upTo)}.
        </p>
      ) : (
        <ActionForm
          // New choices when the date or the figures change.
          key={[upTo, ...projects.map(tickedProjectValue)].join()}
          action={addUnbilledTime.bind(null, slug, invoiceId)}
          label="Add time to invoice"
          pendingLabel="Adding…"
          keepValues
          className="flex flex-col items-start gap-4"
        >
          <input type="hidden" name="upTo" value={upTo} />
          <fieldset className="w-full">
            <legend className="mb-2 text-sm font-medium">
              Projects, up to {formatDate(upTo)}
            </legend>
            <ul className="divide-y rounded-lg border">
              {projects.map((project) => (
                <li key={project.id}>
                  <label className="flex items-start gap-3 p-3">
                    <input
                      type="checkbox"
                      name="project"
                      value={tickedProjectValue(project)}
                      className="mt-1 size-4 shrink-0 accent-primary"
                    />
                    <span className="min-w-0 flex-1 wrap-anywhere">
                      {project.name}
                      {project.isArchived && " (archived)"}
                      <span className="block text-sm text-muted-foreground">
                        {formatDuration(project.minutes)}
                      </span>
                    </span>
                    <span className="font-medium whitespace-nowrap">
                      {formatPaise(project.amountPaise)}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        </ActionForm>
      )}
    </section>
  );
}
