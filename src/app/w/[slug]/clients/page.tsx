import type { Metadata } from "next";
import Link from "next/link";
import { listClients } from "@/clients/clients";
import { TextLink } from "@/components/auth/form-parts";
import {
  ArchiveTabs,
  EmptyState,
  listHref,
  Pagination,
} from "@/components/lists/list-parts";
import { buttonVariants } from "@/components/ui/button";
import { parseListParams } from "@/lib/list-params";
import { requireWorkspacePage } from "@/workspaces/access";

export const metadata: Metadata = { title: "Clients" };

export default async function ClientsPage(
  props: PageProps<"/w/[slug]/clients">,
) {
  const access = await requireWorkspacePage(
    (await props.params).slug,
    "clients:manage",
  );
  const params = parseListParams(await props.searchParams);
  const { items, hasMore } = await listClients(access, params);
  const base = `/w/${access.workspace.slug}/clients`;
  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-xl font-semibold">Clients</h1>
        <Link href={`${base}/new`} className={buttonVariants()}>
          Add client
        </Link>
      </div>
      <ArchiveTabs base={base} archived={params.archived} />
      {items.length > 0 ? (
        <ul className="divide-y rounded-lg border">
          {items.map((client) => (
            <li key={client.id} className="p-3 wrap-anywhere">
              <TextLink href={`${base}/${client.id}`}>{client.name}</TextLink>
              <p className="text-sm text-muted-foreground">
                {client.billingEmail}
              </p>
            </li>
          ))}
        </ul>
      ) : params.page > 1 ? (
        <EmptyState title="There is nothing on this page" />
      ) : params.archived ? (
        <EmptyState title="No archived clients" />
      ) : (
        <EmptyState title="Add your first client">
          <p className="text-sm text-muted-foreground">
            A client is a person or company you work for. You need one before
            you can create a project.
          </p>
          <TextLink href={`${base}/new`}>Add a client</TextLink>
        </EmptyState>
      )}
      <Pagination
        page={params.page}
        hasMore={hasMore}
        hrefFor={(page) => listHref(base, { ...params, page })}
      />
    </>
  );
}
