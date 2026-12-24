"use server";

// Every function exported here can be called by anyone over the internet with
// any arguments. Each one checks its input, the session and the role itself.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireWorkspace } from "@/workspaces/access";
import { idSchema, parseInput, runAction } from "@/workspaces/run-action";
import * as clients from "./clients";
import { clientFormSchema } from "./schema";

export async function createClient(slug: string, data: FormData) {
  return runAction(async () => {
    const access = await requireWorkspace(slug, "clients:manage");
    const input = parseInput(clientFormSchema, Object.fromEntries(data));
    const id = await clients.createClient(access, input);
    redirect(`/w/${access.workspace.slug}/clients/${id}`);
  });
}

export async function updateClient(
  slug: string,
  clientId: string,
  data: FormData,
) {
  return runAction(async () => {
    const access = await requireWorkspace(slug, "clients:manage");
    const id = parseInput(idSchema, clientId);
    const input = parseInput(clientFormSchema, Object.fromEntries(data));
    await clients.updateClient(access, id, input);
    revalidatePath(`/w/${access.workspace.slug}`, "layout");
    return "Client saved.";
  });
}

export async function archiveClient(slug: string, clientId: string) {
  return runAction(async () => {
    const access = await requireWorkspace(slug, "clients:manage");
    const id = parseInput(idSchema, clientId);
    await clients.setClientArchived(access, id, true);
    revalidatePath(`/w/${access.workspace.slug}`, "layout");
    return "Client archived.";
  });
}

export async function restoreClient(slug: string, clientId: string) {
  return runAction(async () => {
    const access = await requireWorkspace(slug, "clients:manage");
    const id = parseInput(idSchema, clientId);
    await clients.setClientArchived(access, id, false);
    revalidatePath(`/w/${access.workspace.slug}`, "layout");
    return "Client restored.";
  });
}
