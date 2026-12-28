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

export async function getSettings(access: WorkspaceAccess): Promise<Settings> {
  assertCan(access, "settings:manage");
  // No filter needed: row-level security returns only this workspace's row.
  const [row] = await withWorkspace(access, (tx) =>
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
      .from(workspaceSettings),
  );
  return row ?? DEFAULT_SETTINGS;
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
