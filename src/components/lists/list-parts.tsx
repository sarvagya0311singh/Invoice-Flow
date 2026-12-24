import Link from "next/link";
import type { ReactNode } from "react";
import { TextLink } from "@/components/auth/form-parts";
import type { ListParams } from "@/lib/list-params";

const listHref = (base: string, { archived, page }: ListParams) => {
  const query = new URLSearchParams();
  if (archived) query.set("show", "archived");
  if (page > 1) query.set("page", String(page));
  return query.size > 0 ? `${base}?${query}` : base;
};

/** Switches between active and archived items. */
export function ArchiveTabs(props: { base: string; archived: boolean }) {
  return (
    <nav aria-label="Filter" className="flex gap-4 text-sm">
      {[false, true].map((archived) => (
        <Link
          key={String(archived)}
          href={listHref(props.base, { archived, page: 1 })}
          aria-current={archived === props.archived ? "page" : undefined}
          className="text-muted-foreground underline-offset-4 hover:underline aria-[current=page]:font-medium aria-[current=page]:text-foreground aria-[current=page]:underline"
        >
          {archived ? "Archived" : "Active"}
        </Link>
      ))}
    </nav>
  );
}

export function Pagination(props: {
  base: string;
  params: ListParams;
  hasMore: boolean;
}) {
  const { base, params, hasMore } = props;
  if (params.page === 1 && !hasMore) return null;
  return (
    <nav aria-label="Pages" className="flex items-center gap-4 text-sm">
      {params.page > 1 && (
        <TextLink href={listHref(base, { ...params, page: params.page - 1 })}>
          Previous
        </TextLink>
      )}
      <span>Page {params.page}</span>
      {hasMore && (
        <TextLink href={listHref(base, { ...params, page: params.page + 1 })}>
          Next
        </TextLink>
      )}
    </nav>
  );
}

export function EmptyState(props: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed p-6">
      <p className="font-medium">{props.title}</p>
      {props.children}
    </div>
  );
}

/** A label and its value, for details that cannot be edited here. */
export function Detail(props: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-muted-foreground">{props.label}</dt>
      <dd className="wrap-anywhere whitespace-pre-line">{props.children}</dd>
    </div>
  );
}
