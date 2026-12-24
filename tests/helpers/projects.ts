import { expect } from "vitest";
import { createClient } from "@/clients/actions";
import { createProject } from "@/projects/actions";
import { as } from "./request";
import { form, type Person } from "./workspaces";

export const CLIENT = {
  name: "Mehta Traders",
  billingEmail: "accounts@mehta.example.test",
  address: "12 Secret Street\r\nPune",
  gstin: "27aapfu0939f1zv",
};
export const PROJECT = {
  name: "Website",
  billingType: "hourly",
  amount: "1,234.56",
};

const newId = (outcome: object, path: string) => {
  expect(outcome).toHaveProperty("redirect");
  const { redirect } = outcome as { redirect: string };
  expect(redirect).toContain(path);
  return redirect.split("/").at(-1)!;
};

export async function newClient(
  by: Person,
  slug: string,
  changes: Partial<typeof CLIENT> = {},
) {
  const data = form({ ...CLIENT, ...changes });
  return newId(
    await as(by.cookie, () => createClient(slug, data)),
    `/w/${slug}/clients/`,
  );
}

export async function newProject(
  by: Person,
  slug: string,
  clientId: string,
  changes: Partial<typeof PROJECT> = {},
) {
  const data = form({ ...PROJECT, ...changes, clientId });
  return newId(
    await as(by.cookie, () => createProject(slug, data)),
    `/w/${slug}/projects/`,
  );
}
