import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminFeedbackRow } from "./row";
import { AdminSignOut } from "./sign-out";
import { Footer, PublicHeader, card, input, label } from "@/components/chrome";
import { getDb } from "@/db";
import { currentAdmin } from "@/lib/admin";
import {
  FEEDBACK_KINDS,
  FEEDBACK_STATUSES,
  FEEDBACK_TIERS,
  KIND_LABEL,
  STATUS_LABEL,
  TIER_LABEL,
} from "@/lib/feedback";
import {
  PAGE_SIZE,
  countFeedback,
  listFeedback,
  parseFeedbackFilters,
  statusCounts,
} from "@/services/feedback";

export default async function AdminFeedbackPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!(await currentAdmin())) redirect("/admin");
  const raw = await searchParams;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(raw)) {
    if (Array.isArray(v)) v.forEach((item) => params.append(k, item));
    else if (v) params.set(k, v);
  }
  const filters = parseFeedbackFilters(params);
  const db = await getDb();
  const [rows, total, counts] = await Promise.all([
    listFeedback(db, filters),
    countFeedback(db, filters),
    statusCounts(db),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const exportQs = params.toString();

  return (
    <>
      <PublicHeader>
        <h1 className="mt-3 text-3xl font-semibold">Feedback</h1>
        <p className="mt-2 text-muted-foreground">
          Notes from farmers. Times are Indiana time (ET).
        </p>
      </PublicHeader>
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <AdminSignOut />
          <a
            className="inline-flex min-h-11 items-center text-primary underline underline-offset-4"
            href={`/api/admin/feedback/export${exportQs ? `?${exportQs}` : ""}`}
          >
            Export CSV
          </a>
        </div>

        <ul className="mb-4 flex flex-wrap gap-2 text-sm" aria-label="Counts by status">
          {FEEDBACK_STATUSES.map((s) => (
            <li key={s} className="rounded-md border px-2 py-1">
              {STATUS_LABEL[s]}: {counts[s]}
            </li>
          ))}
        </ul>

        <form className={`${card} mb-4 grid gap-3 md:grid-cols-2`} method="get">
          <fieldset className="md:col-span-2">
            <legend className={label}>Status</legend>
            <div className="flex flex-wrap gap-2">
              {FEEDBACK_STATUSES.map((s) => (
                <label key={s} className="inline-flex min-h-11 items-center gap-2">
                  <input
                    type="checkbox"
                    name="status"
                    value={s}
                    defaultChecked={filters.status?.includes(s)}
                  />
                  {STATUS_LABEL[s]}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label className={label} htmlFor="kind">
              Type
            </label>
            <select id="kind" name="kind" className={input} defaultValue={filters.kind ?? ""}>
              <option value="">Any</option>
              {FEEDBACK_KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={label} htmlFor="tier">
              Free or pro
            </label>
            <select id="tier" name="tier" className={input} defaultValue={filters.tierPref ?? ""}>
              <option value="">Any</option>
              {FEEDBACK_TIERS.map((t) => (
                <option key={t} value={t}>
                  {TIER_LABEL[t]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={label} htmlFor="stand">
              Stand
            </label>
            <input id="stand" name="stand" className={input} defaultValue={filters.stand ?? ""} />
          </div>
          <div>
            <label className={label} htmlFor="q">
              Search message or note
            </label>
            <input id="q" name="q" className={input} defaultValue={filters.q ?? ""} />
          </div>
          <div>
            <label className={label} htmlFor="from">
              From
            </label>
            <input
              id="from"
              name="from"
              type="date"
              className={input}
              defaultValue={filters.from ?? ""}
            />
          </div>
          <div>
            <label className={label} htmlFor="to">
              To
            </label>
            <input
              id="to"
              name="to"
              type="date"
              className={input}
              defaultValue={filters.to ?? ""}
            />
          </div>
          <label className="inline-flex min-h-11 items-center gap-2 md:col-span-2">
            <input type="checkbox" name="contact" value="1" defaultChecked={filters.contactOk} />
            Has contact consent
          </label>
          <button
            type="submit"
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            Filter
          </button>
        </form>

        <p className="mb-3 text-sm text-muted-foreground">
          {total} note{total === 1 ? "" : "s"}
        </p>

        <div className="flex flex-col gap-3">
          {rows.map((row) => (
            <AdminFeedbackRow key={row.id} row={serialize(row)} />
          ))}
        </div>

        {pages > 1 && (
          <nav aria-label="Pages" className="mt-4 flex gap-3">
            {filters.page && filters.page > 1 && (
              <Link
                className="inline-flex min-h-11 items-center underline"
                href={pageHref(params, filters.page - 1)}
              >
                Previous
              </Link>
            )}
            {(filters.page ?? 1) < pages && (
              <Link
                className="inline-flex min-h-11 items-center underline"
                href={pageHref(params, (filters.page ?? 1) + 1)}
              >
                Next
              </Link>
            )}
          </nav>
        )}
      </main>
      <Footer />
    </>
  );
}

function serialize(row: Awaited<ReturnType<typeof listFeedback>>[number]) {
  return {
    ...row,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function pageHref(params: URLSearchParams, page: number) {
  const next = new URLSearchParams(params);
  next.set("page", String(page));
  return `/admin/feedback?${next.toString()}`;
}
