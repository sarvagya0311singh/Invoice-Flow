import type { InvoiceStatus } from "@/db/schema/invoices";
import { cn } from "cn";

const LABELS: Record<InvoiceStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  void: "Void",
};

export function StatusBadge(props: {
  status: InvoiceStatus;
  isOverdue: boolean;
}) {
  const { status, isOverdue } = props;
  return (
    <span
      className={cn(
        "inline-block rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        status === "draft" && "border-dashed bg-muted",
        status === "void" && "text-muted-foreground",
        isOverdue && "border-destructive/40 text-destructive",
      )}
    >
      {isOverdue ? "Overdue" : LABELS[status]}
    </span>
  );
}
