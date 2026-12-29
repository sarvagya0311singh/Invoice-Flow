"use server";

// Every function exported here can be called by anyone over the internet with
// any arguments. Each one checks its input, the session and the role itself.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireWorkspace } from "@/workspaces/access";
import { idSchema, parseInput, runAction } from "@/workspaces/run-action";
import * as invoices from "./invoices";
import {
  detailsFormSchema,
  lineDescriptionSchema,
  lineFormSchema,
  timeFormSchema,
  totalSchema,
  voidFormSchema,
} from "./schema";
import * as unbilled from "./unbilled-time";

export async function createInvoice(slug: string, data: FormData) {
  return runAction(async () => {
    const access = await requireWorkspace(slug, "invoices:manage");
    const clientId = parseInput(idSchema, data.get("clientId"));
    const id = await invoices.createInvoice(access, clientId);
    redirect(`/w/${access.workspace.slug}/invoices/${id}`);
  });
}

export async function updateDetails(
  slug: string,
  invoiceId: string,
  data: FormData,
) {
  return runAction(async () => {
    const access = await requireWorkspace(slug, "invoices:manage");
    const id = parseInput(idSchema, invoiceId);
    const input = parseInput(detailsFormSchema, Object.fromEntries(data));
    await invoices.updateDetails(access, id, input);
    revalidatePath(`/w/${access.workspace.slug}`, "layout");
    return "Invoice saved.";
  });
}

export async function addLine(slug: string, invoiceId: string, data: FormData) {
  return runAction(async () => {
    const access = await requireWorkspace(slug, "invoices:manage");
    const id = parseInput(idSchema, invoiceId);
    const input = parseInput(lineFormSchema, Object.fromEntries(data));
    await invoices.addLine(access, id, input);
    revalidatePath(`/w/${access.workspace.slug}`, "layout");
    return "Line added.";
  });
}

export async function updateLine(
  slug: string,
  invoiceId: string,
  lineId: string,
  data: FormData,
) {
  return runAction(async () => {
    const access = await requireWorkspace(slug, "invoices:manage");
    const id = parseInput(idSchema, invoiceId);
    const line = parseInput(idSchema, lineId);
    const input = parseInput(lineFormSchema, Object.fromEntries(data));
    await invoices.updateLine(access, id, line, input);
    revalidatePath(`/w/${access.workspace.slug}`, "layout");
    return "Line saved.";
  });
}

export async function updateLineDescription(
  slug: string,
  invoiceId: string,
  lineId: string,
  data: FormData,
) {
  return runAction(async () => {
    const access = await requireWorkspace(slug, "invoices:manage");
    const id = parseInput(idSchema, invoiceId);
    const line = parseInput(idSchema, lineId);
    const input = parseInput(lineDescriptionSchema, Object.fromEntries(data));
    await invoices.updateLineDescription(access, id, line, input);
    revalidatePath(`/w/${access.workspace.slug}`, "layout");
    return "Line saved.";
  });
}

export async function removeLine(
  slug: string,
  invoiceId: string,
  lineId: string,
) {
  return runAction(async () => {
    const access = await requireWorkspace(slug, "invoices:manage");
    const id = parseInput(idSchema, invoiceId);
    await invoices.removeLine(access, id, parseInput(idSchema, lineId));
    revalidatePath(`/w/${access.workspace.slug}`, "layout");
    return "Line removed.";
  });
}

export async function addUnbilledTime(
  slug: string,
  invoiceId: string,
  data: FormData,
) {
  return runAction(async () => {
    const access = await requireWorkspace(slug, "invoices:manage");
    const id = parseInput(idSchema, invoiceId);
    const input = parseInput(timeFormSchema, {
      upTo: data.get("upTo"),
      projects: data.getAll("project"),
    });
    await unbilled.addUnbilledTime(access, id, input);
    revalidatePath(`/w/${access.workspace.slug}`, "layout");
    return "Time added.";
  });
}

export async function deleteDraft(slug: string, invoiceId: string) {
  return runAction(async () => {
    const access = await requireWorkspace(slug, "invoices:manage");
    await invoices.deleteDraft(access, parseInput(idSchema, invoiceId));
    revalidatePath(`/w/${access.workspace.slug}`, "layout");
    redirect(`/w/${access.workspace.slug}/invoices`);
  });
}

/** `seenTotalPaise` is the total on the person's screen. */
export async function finaliseInvoice(
  slug: string,
  invoiceId: string,
  seenTotalPaise: number,
) {
  return runAction(async () => {
    const access = await requireWorkspace(slug, "invoices:manage");
    const id = parseInput(idSchema, invoiceId);
    const total = parseInput(totalSchema, seenTotalPaise);
    const number = await invoices.finaliseInvoice(access, id, total);
    revalidatePath(`/w/${access.workspace.slug}`, "layout");
    return `Invoice finalised as ${number}.`;
  });
}

export async function voidInvoice(
  slug: string,
  invoiceId: string,
  data: FormData,
) {
  return runAction(async () => {
    const access = await requireWorkspace(slug, "invoices:manage");
    const id = parseInput(idSchema, invoiceId);
    const { reason } = parseInput(voidFormSchema, Object.fromEntries(data));
    await invoices.voidInvoice(access, id, reason);
    revalidatePath(`/w/${access.workspace.slug}`, "layout");
    return "Invoice voided.";
  });
}
