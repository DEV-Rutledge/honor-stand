"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { call } from "@/components/client/api";
import { card, input, label } from "@/components/chrome";
import { Button } from "@/components/ui/button";
import {
  FEEDBACK_STATUSES,
  KIND_LABEL,
  STATUS_LABEL,
  TIER_LABEL,
  type FeedbackKind,
  type FeedbackStatus,
  type FeedbackTier,
} from "@/lib/feedback";

export type AdminFeedbackView = {
  id: string;
  standName: string | null;
  source: string;
  kind: FeedbackKind;
  tierPref: FeedbackTier;
  message: string;
  pagePath: string | null;
  contactOk: boolean;
  contact: string | null;
  status: FeedbackStatus;
  adminNote: string;
  createdAt: string;
};

const when = (iso: string) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Indiana/Indianapolis",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso)) + " ET";

export function AdminFeedbackRow({ row }: { row: AdminFeedbackView }) {
  const router = useRouter();
  const [status, setStatus] = useState(row.status);
  const [note, setNote] = useState(row.adminNote);
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  return (
    <article className={`${card} flex flex-col gap-2`} data-testid="feedback-row">
      <p className="text-sm text-muted-foreground">
        {when(row.createdAt)} · {row.standName ?? "Deleted stand"} · {row.source} ·{" "}
        {KIND_LABEL[row.kind]} · {TIER_LABEL[row.tierPref]}
        {row.pagePath ? ` · ${row.pagePath}` : ""}
      </p>
      <p className="whitespace-pre-wrap">{open ? row.message : row.message.slice(0, 240)}</p>
      {row.message.length > 240 && (
        <button
          type="button"
          className="self-start text-sm underline"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? "Show less" : "Show more"}
        </button>
      )}
      {row.contactOk && row.contact && <p className="text-sm">Contact: {row.contact}</p>}
      <div>
        <label className={label} htmlFor={`status-${row.id}`}>
          Status
        </label>
        <select
          id={`status-${row.id}`}
          className={input}
          value={status}
          onChange={(e) => setStatus(e.target.value as FeedbackStatus)}
        >
          {FEEDBACK_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className={label} htmlFor={`note-${row.id}`}>
          Private note
        </label>
        <textarea
          id={`note-${row.id}`}
          className={`${input} min-h-20 py-2`}
          maxLength={2000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          onClick={async () => {
            const r = await call(`/api/admin/feedback/${row.id}`, "POST", {
              status,
              adminNote: note,
            });
            setMsg(r.ok ? "Saved." : r.error);
            if (r.ok) router.refresh();
          }}
        >
          Save
        </Button>
        <Button
          type="button"
          variant="destructive"
          onClick={async () => {
            if (!confirm("Delete this note?")) return;
            const r = await call(`/api/admin/feedback/${row.id}`, "POST", { delete: true });
            if (r.ok) router.refresh();
            else setMsg(r.error);
          }}
        >
          Delete
        </Button>
      </div>
      {msg && <p role="status">{msg}</p>}
    </article>
  );
}
