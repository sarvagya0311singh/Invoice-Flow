"use server";

// Every function exported here can be called by anyone over the internet with
// any arguments. Each one checks its input, the session and the role itself.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireWorkspace } from "@/workspaces/access";
import { idSchema, parseInput, runAction } from "@/workspaces/run-action";
import * as time from "./entries";
import { durationField, entryFormSchema, timerFormSchema } from "./schema";

export async function startTimer(slug: string, data: FormData) {
  return runAction(async () => {
    const access = await requireWorkspace(slug);
    const input = parseInput(timerFormSchema, Object.fromEntries(data));
    await time.startTimer(access, input);
    revalidatePath(`/w/${access.workspace.slug}`, "layout");
    return "Timer started.";
  });
}

export async function stopTimer(slug: string, entryId: string, data: FormData) {
  return runAction(async () => {
    const access = await requireWorkspace(slug);
    const id = parseInput(idSchema, entryId);
    const typed = data.get("duration");
    const realMinutes = typed ? parseInput(durationField, typed) : null;
    await time.stopTimer(access, id, realMinutes);
    revalidatePath(`/w/${access.workspace.slug}`, "layout");
    return "Timer stopped.";
  });
}

export async function createEntry(slug: string, data: FormData) {
  return runAction(async () => {
    const access = await requireWorkspace(slug);
    const input = parseInput(entryFormSchema, Object.fromEntries(data));
    await time.createEntry(access, input);
    revalidatePath(`/w/${access.workspace.slug}`, "layout");
    return "Time added.";
  });
}

export async function updateEntry(
  slug: string,
  entryId: string,
  data: FormData,
) {
  return runAction(async () => {
    const access = await requireWorkspace(slug);
    const id = parseInput(idSchema, entryId);
    const input = parseInput(entryFormSchema, Object.fromEntries(data));
    await time.updateEntry(access, id, input);
    revalidatePath(`/w/${access.workspace.slug}`, "layout");
    return "Time saved.";
  });
}

export async function deleteEntry(slug: string, entryId: string) {
  return runAction(async () => {
    const access = await requireWorkspace(slug);
    const id = parseInput(idSchema, entryId);
    const wasOwn = await time.deleteEntry(access, id);
    revalidatePath(`/w/${access.workspace.slug}`, "layout");
    redirect(`/w/${access.workspace.slug}/time${wasOwn ? "" : "/team"}`);
  });
}
