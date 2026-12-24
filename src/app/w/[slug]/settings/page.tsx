import type { Metadata } from "next";
import {
  AddressField,
  Field,
  GstinField,
  SelectField,
} from "@/components/auth/form-parts";
import { ActionForm } from "@/components/workspaces/action-form";
import { bpsToPercent } from "@/lib/tax-rate";
import { updateSettings } from "@/settings/actions";
import { getSettings } from "@/settings/settings";
import { TIME_ZONES } from "@/settings/time-zones";
import { requireWorkspacePage } from "@/workspaces/access";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage(
  props: PageProps<"/w/[slug]/settings">,
) {
  const access = await requireWorkspacePage(
    (await props.params).slug,
    "settings:manage",
  );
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
        <AddressField defaultValue={settings.address} required />
        <GstinField
          defaultValue={settings.gstin ?? ""}
          hint="15 characters. Leave empty if you are not registered for GST."
        />
        <SelectField
          label="Time zone"
          name="timeZone"
          defaultValue={settings.timeZone}
        >
          {TIME_ZONES.map((zone) => (
            <option key={zone}>{zone}</option>
          ))}
        </SelectField>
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
