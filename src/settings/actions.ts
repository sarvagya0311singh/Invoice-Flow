"use server";

// Every function exported here can be called by anyone over the internet with
// any arguments. Each one checks its input, the session and the role itself.

import { revalidatePath } from "next/cache";
import { requireWorkspace } from "@/workspaces/access";
import { parseInput, runAction } from "@/workspaces/run-action";
import { settingsFormSchema } from "./schema";
import { saveSettings } from "./settings";

export async function updateSettings(slug: string, data: FormData) {
  return runAction(async () => {
    const access = await requireWorkspace(slug, "settings:manage");
    const settings = parseInput(settingsFormSchema, Object.fromEntries(data));
    await saveSettings(access, settings);
    revalidatePath(`/w/${access.workspace.slug}/settings`);
    return "Settings saved.";
  });
}
