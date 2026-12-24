import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import ClientPage from "@/app/w/[slug]/clients/[id]/page";
import {
  archiveClient,
  createClient,
  restoreClient,
  updateClient,
} from "@/clients/actions";
import {
  getClient,
  listClientOptions,
  listClients,
  lockClient,
} from "@/clients/clients";
import { withWorkspace } from "@/db/with-workspace";
import {
  archiveProject,
  assignPerson,
  createProject,
  restoreProject,
  unassignPerson,
  updateProject,
} from "@/projects/actions";
import {
  getProject,
  getProjectBilling,
  listProjects,
} from "@/projects/projects";
import type { WorkspaceAccess } from "@/workspaces/access";
import { CLIENT, newClient, newProject, PROJECT } from "../helpers/projects";
import { as } from "../helpers/request";
import {
  accessFor,
  form,
  newPerson,
  newWorkspace,
  type Person,
} from "../helpers/workspaces";

let owner: Person;
let slug: string;
let access: WorkspaceAccess;

beforeAll(async () => {
  owner = await newPerson();
  slug = await newWorkspace(owner);
  access = await accessFor(owner, slug);
});

const run = <T>(work: () => Promise<T>) => as(owner.cookie, work);
const DONE = { result: { success: expect.any(String) } };
const refused = (text: string) => ({
  result: { error: expect.stringContaining(text) },
});

describe("clients", () => {
  it("are saved with tidy values", async () => {
    const id = await newClient(owner, slug);
    const stored = {
      id,
      name: CLIENT.name,
      billingEmail: CLIENT.billingEmail,
      address: "12 Secret Street\nPune",
      gstin: "27AAPFU0939F1ZV",
      archivedAt: null,
    };
    expect(await getClient(access, id)).toEqual(stored);
    const changes = { ...CLIENT, name: " New name ", address: "", gstin: " " };
    expect(await run(() => updateClient(slug, id, form(changes)))).toEqual(
      DONE,
    );
    expect(await getClient(access, id)).toEqual({
      ...stored,
      name: "New name",
      address: null,
      gstin: null,
    });
  });

  it.each([
    ["name", " "],
    ["name", "x".repeat(201)],
    ["billingEmail", ""],
    ["billingEmail", "not-an-email"],
    ["address", "x".repeat(501)],
    ["gstin", "ABC"],
  ])("refuse %s = %j", async (field, value) => {
    const data = form({ ...CLIENT, [field]: value });
    expect(await run(() => createClient(slug, data))).toHaveProperty(
      "result.error",
    );
  });

  it("treat an invalid or unknown id as not found", async () => {
    for (const id of ["1", "' or 1=1", crypto.randomUUID()]) {
      const props = {
        params: Promise.resolve({ slug, id }),
        searchParams: Promise.resolve({}),
      };
      expect(await run(() => ClientPage(props))).toEqual({ status: 404 });
    }
    expect(await run(() => archiveClient(slug, "1"))).toHaveProperty(
      "result.error",
    );
  });
});

describe("projects", () => {
  let clientId: string;

  beforeAll(async () => {
    clientId = await newClient(owner, slug);
  });

  it("store only the amount that matches the billing type", async () => {
    const id = await newProject(owner, slug, clientId);
    expect(await getProjectBilling(access, id)).toEqual({
      clientId,
      ratePaise: 123_456,
      fixedFeePaise: null,
    });
    const fixed = { ...PROJECT, billingType: "fixed", amount: "10,00,00,000" };
    expect(await run(() => updateProject(slug, id, form(fixed)))).toEqual(DONE);
    expect(await getProjectBilling(access, id)).toEqual({
      clientId,
      ratePaise: null,
      fixedFeePaise: 10_000_000_000,
    });
  });

  it.each([
    ["name", ""],
    ["billingType", "weekly"],
    ["amount", ""],
    ["amount", "0"],
    ["amount", "0.00"],
    ["amount", "-5"],
    ["amount", "1.234"],
    ["amount", "10,00,00,001"],
    ["clientId", ""],
    ["clientId", "not-an-id"],
  ])("refuse %s = %j", async (field, value) => {
    const data = form({ ...PROJECT, clientId, [field]: value });
    expect(await run(() => createProject(slug, data))).toHaveProperty(
      "result.error",
    );
  });

  it("keep their client, whatever is sent", async () => {
    const id = await newProject(owner, slug, clientId);
    const other = await newClient(owner, slug, { name: "Other" });
    const data = form({ ...PROJECT, clientId: other, client_id: other });
    expect(await run(() => updateProject(slug, id, data))).toEqual(DONE);
    expect(await getProjectBilling(access, id)).toMatchObject({ clientId });
    // The database refuses too, in case a later change forgets this rule.
    await expect(
      withWorkspace(access, (tx) =>
        tx.execute(sql`update projects set client_id = ${other}`),
      ),
    ).rejects.toMatchObject({
      cause: { message: "The client of a project cannot be changed" },
    });
  });

  it.each([
    ["hourly", "null", "null"],
    ["hourly", "100", "100"],
    ["hourly", "null", "100"],
    ["hourly", "0", "null"],
    ["hourly", "10000000001", "null"],
    ["fixed", "null", "null"],
    ["fixed", "100", "null"],
    ["fixed", "null", "-1"],
    ["weekly", "100", "null"],
  ])(
    "cannot be stored as %s with rate %s and fee %s",
    async (type, rate, fee) => {
      await expect(
        withWorkspace(access, (tx) =>
          tx.execute(
            sql`insert into projects
                  (workspace_id, client_id, name, billing_type, rate_paise, fixed_fee_paise)
                values (${access.workspace.id}, ${clientId}, 'x', ${type},
                        ${sql.raw(rate)}, ${sql.raw(fee)})`,
          ),
        ),
      ).rejects.toMatchObject({
        cause: { constraint: "projects_billing_check" },
      });
    },
  );
});

describe("archiving", () => {
  it("a client needs all its projects archived first", async () => {
    const clientId = await newClient(owner, slug);
    const id = await newProject(owner, slug, clientId);
    const archive = () => run(() => archiveClient(slug, clientId));
    expect(await archive()).toEqual(refused("active projects first"));
    expect(await run(() => archiveProject(slug, id))).toEqual(DONE);
    expect(await archive()).toEqual(DONE);

    expect(await run(() => restoreProject(slug, id))).toEqual(
      refused("client is archived"),
    );
    const data = form({ ...PROJECT, clientId });
    expect(await run(() => createProject(slug, data))).toEqual(
      refused("client is archived"),
    );

    expect(await run(() => restoreClient(slug, clientId))).toEqual(DONE);
    expect(await run(() => restoreProject(slug, id))).toEqual(DONE);
    expect(await getProject(access, id)).toMatchObject({ isArchived: false });
  });

  it("makes clients and projects read-only", async () => {
    const clientId = await newClient(owner, slug);
    const id = await newProject(owner, slug, clientId);
    await run(() => archiveProject(slug, id));
    await run(() => archiveClient(slug, clientId));
    const person = access.user.id;
    for (const attempt of [
      () => updateClient(slug, clientId, form({ ...CLIENT, name: "x" })),
      () => updateProject(slug, id, form({ ...PROJECT, name: "x" })),
      () => assignPerson(slug, id, form({ userId: person })),
      () => unassignPerson(slug, id, person),
    ]) {
      expect(await run(attempt)).toEqual(refused("Restore this"));
    }
    expect(await getClient(access, clientId)).toMatchObject({
      name: CLIENT.name,
    });
    expect(await getProject(access, id)).toMatchObject({ name: PROJECT.name });
  });

  it("cannot overlap with creating a project under the same client", async () => {
    for (let round = 0; round < 12; round++) {
      const clientId = await newClient(owner, slug);
      const data = form({ ...PROJECT, clientId });
      const create = () => run(() => createProject(slug, data));
      const archive = () => run(() => archiveClient(slug, clientId));
      await Promise.all(
        round % 2 ? [create(), archive()] : [archive(), create()],
      );
      const { rows } = await withWorkspace(access, (tx) =>
        tx.execute<{ archived: boolean; active: number }>(
          sql`select c.archived_at is not null as archived,
                     count(p.id)::int as active
              from clients c
              left join projects p on p.client_id = c.id and p.archived_at is null
              where c.id = ${clientId} group by c.id`,
        ),
      );
      // Exactly one of the two won.
      expect(rows[0].active).toBe(rows[0].archived ? 0 : 1);
    }
  });

  it.each(["create", "restore"])(
    "waits for a %s that has already started",
    async (kind) => {
      const clientId = await newClient(owner, slug);
      const id = await newProject(owner, slug, clientId);
      await run(() => archiveProject(slug, id));

      // Hold the client lock, as a create or restore in progress would.
      let archiving: Promise<unknown> | undefined;
      await withWorkspace(access, async (tx) => {
        await lockClient(tx, clientId);
        archiving = run(() => archiveClient(slug, clientId));
        const winner = await Promise.race([
          archiving,
          new Promise((resolve) => setTimeout(resolve, 300, "still waiting")),
        ]);
        expect(winner).toBe("still waiting");
        await tx.execute(
          kind === "restore"
            ? sql`update projects set archived_at = null where id = ${id}`
            : sql`insert into projects (workspace_id, client_id, name, billing_type, rate_paise)
                  values (${access.workspace.id}, ${clientId}, 'New', 'hourly', 100)`,
        );
      });
      expect(await archiving).toEqual(refused("active projects first"));
    },
  );
});

describe("lists", () => {
  it("are sorted by name in pages of 50, with archived items apart", async () => {
    const person = await newPerson();
    const own = await newWorkspace(person, "Big List");
    const big = await accessFor(person, own);
    await withWorkspace(big, (tx) =>
      tx.execute(
        sql`insert into clients (workspace_id, name, billing_email)
            select ${big.workspace.id},
                   (case when n % 2 = 0 then 'client ' else 'Client ' end) || lpad(n::text, 3, '0'),
                   'x@example.test'
            from generate_series(120, 1, -1) n`,
      ),
    );
    const names = async (page: number, archived = false) => {
      const result = await listClients(big, { page, archived });
      return { ...result, items: result.items.map((c) => c.name.slice(-3)) };
    };
    const expected = (from: number, to: number) =>
      Array.from({ length: to - from + 1 }, (_, i) =>
        String(from + i).padStart(3, "0"),
      );
    expect(await names(1)).toEqual({ items: expected(1, 50), hasMore: true });
    expect(await names(2)).toEqual({ items: expected(51, 100), hasMore: true });
    expect(await names(3)).toEqual({
      items: expected(101, 120),
      hasMore: false,
    });
    expect(await names(4)).toEqual({ items: [], hasMore: false });

    const [first] = (await listClients(big, { page: 1, archived: false }))
      .items;
    await as(person.cookie, () => archiveClient(own, first.id));
    expect(await names(1, true)).toEqual({ items: ["001"], hasMore: false });
    expect((await names(1)).items[0]).toBe("002");
    expect(await listClientOptions(big)).toHaveLength(119);
    expect(await listProjects(big, { page: 1, archived: true })).toEqual({
      items: [],
      hasMore: false,
    });
  });
});
