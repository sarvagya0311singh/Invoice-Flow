import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Field } from "@/components/auth/form-parts";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ActionForm } from "@/components/workspaces/action-form";
import { bpsToPercent } from "@/lib/tax-rate";
import { updateSettings } from "@/settings/actions";
import { getSettings } from "@/settings/settings";
import { TIME_ZONES } from "@/settings/time-zones";
import { requireWorkspace } from "@/workspaces/access";
import { can } from "@/workspaces/permissions";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage(
  props: PageProps<"/w/[slug]/settings">,
) {
  const access = await requireWorkspace((await props.params).slug);
  if (!can(access.role, "settings:manage")) notFound();
  const settings = await getSettings(access);
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">Settings</h1>
        <p className="text-sm text-muted-foreground">
          These details will appear on your invoices.
        </p>
      </div>
      <ActionForm
        action={updateSettings.bind(null, access.workspace.slug)}
        label="Save settings"
        pendingLabel="Saving…"
        keepValues
        className="flex max-w-md flex-col gap-5"
      >
        <Field
          label="Legal name"
          name="legalName"
          defaultValue={settings.legalName}
          maxLength={200}
          autoComplete="organization"
        />
        <div className="flex flex-col gap-2">
          <Label htmlFor="address">Address</Label>
          <Textarea
            id="address"
            name="address"
            defaultValue={settings.address}
            required
            maxLength={500}
            rows={4}
          />
        </div>
        <Field
          label="GSTIN (optional)"
          name="gstin"
          defaultValue={settings.gstin ?? ""}
          required={false}
          autoComplete="off"
          className="uppercase"
          hint="15 characters. Leave empty if you are not registered for GST."
        />
        <div className="flex flex-col gap-2">
          <Label htmlFor="timeZone">Time zone</Label>
          <select
            id="timeZone"
            name="timeZone"
            defaultValue={settings.timeZone}
            className="h-8 w-full rounded-lg border border-input bg-background px-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
          >
            {TIME_ZONES.map((zone) => (
              <option key={zone}>{zone}</option>
            ))}
          </select>
        </div>
        <Field
          label="Invoice prefix"
          name="invoicePrefix"
          defaultValue={settings.invoicePrefix}
          maxLength={4}
          autoComplete="off"
          className="uppercase"
          hint="1 to 4 letters or digits, such as INV."
        />
        <Field
          label="Tax name"
          name="defaultTaxLabel"
          defaultValue={settings.defaultTaxLabel}
          maxLength={30}
        />
        <Field
          label="Tax rate (%)"
          name="defaultTaxRateBps"
          defaultValue={bpsToPercent(settings.defaultTaxRateBps)}
          inputMode="decimal"
          autoComplete="off"
          hint="For example 18 or 18.5. Use 0 if you do not charge tax."
        />
        <Field
          label="Payment terms (days)"
          name="paymentTermsDays"
          defaultValue={settings.paymentTermsDays}
          inputMode="numeric"
          autoComplete="off"
          hint="How long clients have to pay, from 0 to 365 days."
        />
      </ActionForm>
    </>
  );
}
