import { InvoiceActions } from "@/components/client/invoice-actions";
import { card } from "@/components/chrome";
import { formatCents } from "@/lib/money";
import { METHOD_LABEL } from "@/lib/payments";
import { isUnclaimed, STATUS_LABEL, type Invoice } from "@/services/invoices";

const tone: Record<Invoice["status"], string> = {
  open: "bg-muted",
  buyer_paid: "bg-secondary text-secondary-foreground",
  received: "bg-[color-mix(in_srgb,var(--primary)_22%,var(--card))] text-foreground",
  not_received: "bg-[#fde7e4] text-[#8a1c14]",
  cancelled: "bg-muted text-muted-foreground",
};

export function InvoiceCard({
  inv,
  timeZone,
  showDate = false,
}: {
  inv: Invoice;
  timeZone: string;
  showDate?: boolean;
}) {
  const when = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    ...(showDate ? { month: "short", day: "numeric" } : {}),
  }).format(inv.createdAt);
  const unclaimed = isUnclaimed(inv);
  return (
    <article className={`${card} flex flex-col gap-3`} aria-label={`Invoice ${inv.number}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">
          #{inv.number} · {formatCents(inv.totalCents)}
        </h3>
        <span
          className={`rounded-full px-2.5 py-0.5 text-sm font-medium ${unclaimed ? "bg-[#fde7e4] text-[#8a1c14]" : tone[inv.status]}`}
        >
          {unclaimed ? "Unclaimed" : STATUS_LABEL[inv.status]}
        </span>
      </div>
      <p className="text-sm text-muted-foreground">
        {when}
        {inv.method ? ` · ${METHOD_LABEL[inv.method]}` : " · no payment option chosen"}
        {inv.confirmedBy === "stripe" ? " · confirmed by card" : ""}
      </p>
      {inv.confirmedBy === "stripe" && inv.status === "received" && (
        <p className="text-sm text-muted-foreground">
          Card payment confirmed automatically
          {inv.paidCents !== null && inv.paidCents !== inv.totalCents
            ? ` (${formatCents(inv.paidCents)})`
            : ""}
          .
        </p>
      )}
      <ul className="text-sm">
        {inv.lines.map((l, i) => (
          <li key={i} className="flex justify-between gap-3">
            <span>
              {l.qty} × {l.name}
            </span>
            <span>{formatCents(l.qty * l.unitCents)}</span>
          </li>
        ))}
      </ul>
      <InvoiceActions id={inv.id} number={inv.number} status={inv.status} />
    </article>
  );
}
