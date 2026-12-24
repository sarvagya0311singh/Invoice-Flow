"use server";

// Every function exported here can be called by anyone over the internet with
// any arguments. Each one checks its input, the session and the role itself.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireWorkspace } from "@/workspaces/access";
import { idSchema, parseInput, runAction } from "@/workspaces/run-action";
import * as projects from "./projects";
import { projectFormSchema } from "./schema";

export async function createProject(slug: string, data: FormData) {
  return runAction(async () => {
    const access = await requireWorkspace(slug, "projects:manage");
    const clientId = parseInput(idSchema, data.get("clientId"));
    const input = parseInput(projectFormSchema, Object.fromEntries(data));
    const id = await projects.createProject(access, clientId, input);
    redirect(`/w/${access.workspace.slug}/projects/${id}`);
  });
}

export async function updateProject(
  slug: string,
  projectId: string,
  data: FormData,
) {
  return runAction(async () => {
    const access = await requireWorkspace(slug, "projects:manage");
    const id = parseInput(idSchema, projectId);
    const input = parseInput(projectFormSchema, Object.fromEntries(data));
    await projects.updateProject(access, id, input);
    revalidatePath(`/w/${access.workspace.slug}`, "layout");
    return "Project saved.";
  });
}

export async function archiveProject(slug: string, projectId: string) {
  return runAction(async () => {
    const access = await requireWorkspace(slug, "projects:manage");
    await projects.archiveProject(access, parseInput(idSchema, projectId));
    revalidatePath(`/w/${access.workspace.slug}`, "layout");
    return "Project archived.";
  });
}

export async function restoreProject(slug: string, projectId: string) {
  return runAction(async () => {
    const access = await requireWorkspace(slug, "projects:manage");
    await projects.restoreProject(access, parseInput(idSchema, projectId));
    revalidatePath(`/w/${access.workspace.slug}`, "layout");
    return "Project restored.";
  });
}

export async function assignPerson(
  slug: string,
  projectId: string,
  data: FormData,
) {
  return runAction(async () => {
    const access = await requireWorkspace(slug, "projects:manage");
    const id = parseInput(idSchema, projectId);
    const userId = parseInput(idSchema, data.get("userId"));
    await projects.assignPerson(access, id, userId);
    revalidatePath(`/w/${access.workspace.slug}`, "layout");
    return "Person assigned.";
  });
}

export async function unassignPerson(
  slug: string,
  projectId: string,
  userId: string,
) {
  return runAction(async () => {
    const access = await requireWorkspace(slug, "projects:manage");
    await projects.unassignPerson(
      access,
      parseInput(idSchema, projectId),
      parseInput(idSchema, userId),
    );
    revalidatePath(`/w/${access.workspace.slug}`, "layout");
    return "Person removed from the project.";
  });
}
