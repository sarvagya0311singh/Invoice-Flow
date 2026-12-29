import "server-only";
import { sql } from "drizzle-orm";
import { workspaceSettings } from "@/db/schema/workspace-settings";
import { withWorkspace, type WorkspaceTx } from "@/db/with-workspace";
import { assertCan, type WorkspaceAccess } from "@/workspaces/access";
import { DEFAULT_SETTINGS, type Settings } from "./schema";

/** Only the time zone, because members must not receive the other settings. */
export async function getTimeZone(tx: WorkspaceTx): Promise<string> {
  const [row] = await tx
    .select({ timeZone: workspaceSettings.timeZone })
    .from(workspaceSettings);
  return row?.timeZone ?? DEFAULT_SETTINGS.timeZone;
}

// No filter needed: row-level security returns only this workspace's row.
const selectSettings = (tx: WorkspaceTx) =>
  tx
    .select({
      legalName: workspaceSettings.legalName,
      address: workspaceSettings.address,
      gstin: workspaceSettings.gstin,
      timeZone: workspaceSettings.timeZone,
      invoicePrefix: workspaceSettings.invoicePrefix,
      defaultTaxLabel: workspaceSettings.defaultTaxLabel,
      defaultTaxRateBps: workspaceSettings.defaultTaxRateBps,
      paymentTermsDays: workspaceSettings.paymentTermsDays,
    })
    .from(workspaceSettings);

/**
 * All the settings, inside a transaction, or undefined if nobody has saved them
 * yet. Check the role first: members must not receive these.
 */
export async function readSettings(
  tx: WorkspaceTx,
): Promise<Settings | undefined> {
  const [row] = await selectSettings(tx);
  return row;
}

/** The same, and nobody can change them until the transaction ends. */
export async function lockSettings(
  tx: WorkspaceTx,
): Promise<Settings | undefined> {
  const [row] = await selectSettings(tx).for("update");
  return row;
}

export async function getSettings(access: WorkspaceAccess): Promise<Settings> {
  assertCan(access, "settings:manage");
  return (await withWorkspace(access, readSettings)) ?? DEFAULT_SETTINGS;
}

export async function saveSettings(
  access: WorkspaceAccess,
  settings: Settings,
) {
  assertCan(access, "settings:manage");
  await withWorkspace(access, (tx) =>
    tx
      .insert(workspaceSettings)
      .values({ ...settings, workspaceId: access.workspace.id })
      .onConflictDoUpdate({
        target: workspaceSettings.workspaceId,
        set: { ...settings, updatedAt: sql`now()` },
      }),
  );
}
