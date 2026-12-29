import "server-only";
import { and, asc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { clients } from "@/db/schema/clients";
import { invoices } from "@/db/schema/invoices";
import { projects } from "@/db/schema/projects";
import { withWorkspace, type WorkspaceTx } from "@/db/with-workspace";
import { PAGE_SIZE, toPage, type ListParams } from "@/lib/list-params";
import { assertCan, type WorkspaceAccess } from "@/workspaces/access";
import { UserFacingError } from "@/workspaces/errors";
import type { ClientInput } from "./schema";

const byName = [asc(sql`lower(${clients.name})`), asc(clients.id)];

export function listClients(
  access: WorkspaceAccess,
  { archived, page }: ListParams,
) {
  assertCan(access, "clients:manage");
  return withWorkspace(access, async (tx) =>
    toPage(
      await tx
        .select({
          id: clients.id,
          name: clients.name,
          billingEmail: clients.billingEmail,
        })
        .from(clients)
        .where(
          archived ? isNotNull(clients.archivedAt) : isNull(clients.archivedAt),
        )
        .orderBy(...byName)
        .limit(PAGE_SIZE + 1)
        .offset((page - 1) * PAGE_SIZE),
    ),
  );
}

/** Every active client, for choosing one in a form. */
export function listClientOptions(access: WorkspaceAccess) {
  assertCan(access, "clients:manage");
  return withWorkspace(access, (tx) =>
    tx
      .select({ id: clients.id, name: clients.name })
      .from(clients)
      .where(isNull(clients.archivedAt))
      .orderBy(...byName),
  );
}

export async function getClient(access: WorkspaceAccess, id: string) {
  assertCan(access, "clients:manage");
  const [client] = await withWorkspace(access, (tx) =>
    tx
      .select({
        id: clients.id,
        name: clients.name,
        billingEmail: clients.billingEmail,
        address: clients.address,
        gstin: clients.gstin,
        archivedAt: clients.archivedAt,
      })
      .from(clients)
      .where(eq(clients.id, id)),
  );
  return client;
}

/**
 * Locks the client until the transaction ends. Archiving a client, creating or
 * restoring a project under it, and creating or finalising an invoice for it all
 * start here, so they wait for each other.
 */
export async function lockClient(tx: WorkspaceTx, id: string) {
  const [client] = await tx
    .select({ archivedAt: clients.archivedAt })
    .from(clients)
    .where(eq(clients.id, id))
    .for("update");
  if (!client) throw new UserFacingError("That client could not be found.");
  return { isArchived: client.archivedAt !== null };
}

export async function createClient(
  access: WorkspaceAccess,
  input: ClientInput,
) {
  assertCan(access, "clients:manage");
  const [client] = await withWorkspace(access, (tx) =>
    tx
      .insert(clients)
      .values({ ...input, workspaceId: access.workspace.id })
      .returning({ id: clients.id }),
  );
  return client.id;
}

export function updateClient(
  access: WorkspaceAccess,
  id: string,
  input: ClientInput,
) {
  assertCan(access, "clients:manage");
  return withWorkspace(access, async (tx) => {
    const { isArchived } = await lockClient(tx, id);
    if (isArchived) {
      throw new UserFacingError("Restore this client before changing it.");
    }
    await tx
      .update(clients)
      .set({ ...input, updatedAt: sql`now()` })
      .where(eq(clients.id, id));
  });
}

export function setClientArchived(
  access: WorkspaceAccess,
  id: string,
  archived: boolean,
) {
  assertCan(access, "clients:manage");
  return withWorkspace(access, async (tx) => {
    const { isArchived } = await lockClient(tx, id);
    if (isArchived === archived) return;
    if (archived) {
      const active = await tx.$count(
        projects,
        and(eq(projects.clientId, id), isNull(projects.archivedAt)),
      );
      if (active > 0) {
        throw new UserFacingError(
          `Archive this client's active projects first (${active}).`,
        );
      }
      const drafts = await tx.$count(
        invoices,
        and(eq(invoices.clientId, id), eq(invoices.status, "draft")),
      );
      if (drafts > 0) {
        throw new UserFacingError(
          `Finalise or delete this client's draft invoices first (${drafts}).`,
        );
      }
    }
    await tx
      .update(clients)
      .set({ archivedAt: archived ? sql`now()` : null, updatedAt: sql`now()` })
      .where(eq(clients.id, id));
  });
}
