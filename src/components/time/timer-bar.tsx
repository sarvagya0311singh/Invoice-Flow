import { Field, SelectField } from "@/components/auth/form-parts";
import { ActionForm } from "@/components/workspaces/action-form";
import { startTimer } from "@/time/actions";
import { getTimerBar } from "@/time/queries";
import type { WorkspaceAccess } from "@/workspaces/access";
import { RunningTimer } from "./running-timer";

/** The timer at the top of every workspace page. */
export async function TimerBar({ access }: { access: WorkspaceAccess }) {
  const { running, timeZone, projects } = await getTimerBar(access);
  const { slug } = access.workspace;

  if (running?.startedAt) {
    const { id, projectName, note, startedAt } = running;
    const started = new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
      timeZone,
    });
    return (
      <section aria-label="Timer">
        <RunningTimer
          key={id}
          slug={slug}
          timer={{ id, projectName, note }}
          startedAt={startedAt.toISOString()}
          startedLabel={started.format(startedAt)}
        />
      </section>
    );
  }
  if (projects.length === 0) return null;
  return (
    <section aria-label="Timer">
      <ActionForm
        action={startTimer.bind(null, slug)}
        label="Start timer"
        pendingLabel="Starting…"
        className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]"
      >
        <SelectField id="timer-project" label="Project" name="projectId">
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name} ({project.clientName})
            </option>
          ))}
        </SelectField>
        <Field
          id="timer-note"
          label="Note (optional)"
          name="note"
          required={false}
          maxLength={500}
          autoComplete="off"
        />
      </ActionForm>
    </section>
  );
}
