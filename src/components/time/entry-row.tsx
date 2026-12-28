import { TextLink } from "@/components/auth/form-parts";
import { formatDuration } from "@/lib/duration";

export function EntryRow(props: {
  href: string;
  entry: {
    projectName: string;
    clientName: string;
    durationMinutes: number;
    billable: boolean;
    note: string | null;
  };
  /** Extra details before the client, such as the person and date. */
  details?: string;
}) {
  const { href, entry, details } = props;
  return (
    <li className="flex items-start justify-between gap-4 p-3">
      <div className="min-w-0 wrap-anywhere">
        <TextLink href={href}>{entry.projectName}</TextLink>
        <p className="text-sm text-muted-foreground">
          {[details, entry.clientName, entry.billable ? null : "Not billable"]
            .filter(Boolean)
            .join(", ")}
        </p>
        {entry.note && (
          <p className="text-sm whitespace-pre-line">{entry.note}</p>
        )}
      </div>
      <p className="font-medium whitespace-nowrap">
        {formatDuration(entry.durationMinutes)}
      </p>
    </li>
  );
}
