import { sql, type SQL } from "drizzle-orm";
import { expect } from "vitest";
import { withWorkspace } from "@/db/with-workspace";
import { createEntry, startTimer } from "@/time/actions";
import type { WorkspaceAccess } from "@/workspaces/access";
import { as } from "./request";
import { form, type Person } from "./workspaces";

export const DONE = { result: { success: expect.any(String) } };
export const refused = (text: string) => ({
  result: { error: expect.stringContaining(text) },
});
export const MISSING = refused("could not be found");

export type Row = {
  id: string;
  user_id: string;
  project_id: string;
  work_date: string;
  started_at: string | null;
  ended_at: string | null;
  duration_minutes: number | null;
  billable: boolean;
  rate_paise: string | null;
  note: string | null;
};

/** Reads or changes the tables directly, to check or set up what pages hide. */
export async function query<T extends Record<string, unknown> = Row>(
  access: WorkspaceAccess,
  statement: SQL,
) {
  const { rows } = await withWorkspace(access, (tx) =>
    tx.execute<T>(statement),
  );
  return rows;
}

export async function readEntry(access: WorkspaceAccess, id: string) {
  const [row] = await query(
    access,
    sql`select * from time_entries where id = ${id}`,
  );
  return row;
}

/** The newest entry of the person that `access` belongs to. */
export async function latestEntry(access: WorkspaceAccess) {
  const [row] = await query(
    access,
    sql`select * from time_entries where user_id = ${access.user.id}
        order by created_at desc limit 1`,
  );
  return row;
}

export const start = (person: Person, slug: string, projectId: string) =>
  as(person.cookie, () => startTimer(slug, form({ projectId, note: "" })));

export const ENTRY = {
  workDate: "2026-12-01",
  durationMinutes: "1h 30m",
  note: "",
  billable: "on",
};
export type EntryForm = typeof ENTRY & { projectId: string };

/** An empty `billable` means an unticked box, which browsers do not send. */
export function entryForm(values: Partial<EntryForm>) {
  const data = form({ ...ENTRY, ...values });
  if (!data.get("billable")) data.delete("billable");
  return data;
}

export async function addEntry(
  person: Person,
  access: WorkspaceAccess,
  values: Partial<EntryForm> & { projectId: string },
) {
  const { slug } = access.workspace;
  expect(
    await as(person.cookie, () => createEntry(slug, entryForm(values))),
  ).toEqual(DONE);
  return (await latestEntry(access)).id;
}
