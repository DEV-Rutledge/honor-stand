"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { call } from "./api";
import { MascotImage } from "./mascot-image";
import type { FeedbackKind, FeedbackTier } from "@/lib/feedback";
import "./feedback-mascot.css";

export type FeedbackDraft = {
  kind: FeedbackKind;
  tierPref: FeedbackTier;
  message: string;
  contactOk: boolean;
  contact: string;
};

export const EMPTY_DRAFT: FeedbackDraft = {
  kind: "idea",
  tierPref: "unsure",
  message: "",
  contactOk: false,
  contact: "",
};

export function FeedbackSheet({
  draft,
  onDraft,
  onClose,
  onHide,
  pagePath,
}: {
  draft: FeedbackDraft;
  onDraft: (next: FeedbackDraft) => void;
  onClose: () => void;
  onHide: () => void;
  pagePath: string;
}) {
  const headingId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    headingRef.current?.focus();
    const node = dialogRef.current;
    if (!node) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== "Tab") return;
      const focusable = [
        ...node.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((el) => !el.hasAttribute("disabled") && el.tabIndex !== -1);
      if (!focusable.length) return;
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  async function send(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const message = draft.message.trim();
    if (message.length < 3) {
      setError("Write at least 3 characters.");
      return;
    }
    setBusy(true);
    const r = await call("/api/manage/feedback", "POST", {
      kind: draft.kind,
      tierPref: draft.kind === "praise" ? "unsure" : draft.tierPref,
      message: draft.message,
      contactOk: draft.contactOk,
      contact: draft.contactOk ? draft.contact : "",
      pagePath,
      website: "",
    });
    setBusy(false);
    if (!r.ok) {
      setError(
        r.error.includes("several notes")
          ? "You've sent several notes recently. Try again later."
          : "That didn't send. Check your signal and try again.",
      );
      return;
    }
    setDone(true);
    onDraft(EMPTY_DRAFT);
  }

  return (
    <div className="hs-mascot-layer">
      <button type="button" aria-label="Close" className="hs-mascot-backdrop" onClick={onClose} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className="hs-mascot-sheet"
      >
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 8,
            marginBottom: 12,
          }}
        >
          <h2
            id={headingId}
            ref={headingRef}
            tabIndex={-1}
            style={{ margin: 0, fontSize: 20, fontWeight: 600, outline: "none" }}
          >
            Tell Ryan what you think
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="hs-mascot-close">
            ×
          </button>
        </div>

        {done ? (
          <div
            role="status"
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 12,
              padding: "8px 0",
            }}
          >
            <MascotImage pose="happy" size={72} />
            <p style={{ margin: 0, textAlign: "center", fontSize: 18, fontWeight: 600 }}>
              Thanks! Ryan will read this.
            </p>
            <button type="button" className="hs-mascot-done" onClick={onClose}>
              Done
            </button>
          </div>
        ) : (
          <form
            style={{ display: "flex", flexDirection: "column", gap: 12 }}
            onSubmit={(e) => void send(e)}
          >
            <p className="hs-mascot-muted" style={{ margin: 0, fontSize: 14 }}>
              Ryan builds Honor Stand and reads every note.
            </p>

            <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
              <legend style={{ marginBottom: 4, fontSize: 14, fontWeight: 600 }}>
                What is this?
              </legend>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {(
                  [
                    ["idea", "Idea"],
                    ["problem", "Problem"],
                    ["praise", "Praise"],
                  ] as const
                ).map(([value, text]) => (
                  <label key={value} className="hs-mascot-choice">
                    <input
                      type="radio"
                      name="kind"
                      value={value}
                      checked={draft.kind === value}
                      onChange={() => onDraft({ ...draft, kind: value })}
                    />
                    {text}
                  </label>
                ))}
              </div>
            </fieldset>

            {draft.kind !== "praise" && (
              <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
                <legend style={{ marginBottom: 4, fontSize: 14, fontWeight: 600 }}>
                  Should this be free or a paid pro feature?
                </legend>
                <p className="hs-mascot-muted" style={{ margin: "0 0 8px", fontSize: 14 }}>
                  Ryan decides what gets built.
                </p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {(
                    [
                      ["free", "Free"],
                      ["pro", "Pro"],
                      ["unsure", "Not sure"],
                    ] as const
                  ).map(([value, text]) => (
                    <label key={value} className="hs-mascot-choice">
                      <input
                        type="radio"
                        name="tier"
                        value={value}
                        checked={draft.tierPref === value}
                        onChange={() => onDraft({ ...draft, tierPref: value })}
                      />
                      {text}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            <div>
              <label
                htmlFor="feedback-message"
                style={{ display: "block", marginBottom: 4, fontSize: 14, fontWeight: 600 }}
              >
                Your message
              </label>
              <textarea
                id="feedback-message"
                className="hs-mascot-field"
                style={{ minHeight: 112 }}
                value={draft.message}
                maxLength={2000}
                placeholder="What would make your stand easier to run?"
                aria-describedby={error ? "feedback-error" : "feedback-count"}
                onChange={(e) => onDraft({ ...draft, message: e.target.value })}
              />
              {draft.message.length >= 1800 && (
                <p
                  id="feedback-count"
                  className="hs-mascot-muted"
                  style={{ margin: "4px 0 0", fontSize: 14 }}
                >
                  {draft.message.length} / 2,000
                </p>
              )}
            </div>

            <div hidden aria-hidden="true">
              <label htmlFor="feedback-website">Website</label>
              <input id="feedback-website" name="website" tabIndex={-1} autoComplete="off" />
            </div>

            <p style={{ margin: 0, fontSize: 14 }}>
              Ryan will see your message, your choices above, your stand&apos;s name, and which page
              you sent it from. He won&apos;t see your owner key, your sales, or your buyers.
            </p>

            <label
              className="hs-mascot-choice"
              style={{ border: 0, background: "transparent", padding: 0 }}
            >
              <input
                type="checkbox"
                checked={draft.contactOk}
                onChange={(e) => onDraft({ ...draft, contactOk: e.target.checked })}
              />
              It&apos;s OK for Ryan to contact me about this.
            </label>
            {draft.contactOk && (
              <div>
                <label
                  htmlFor="feedback-contact"
                  style={{ display: "block", marginBottom: 4, fontSize: 14, fontWeight: 600 }}
                >
                  Email or phone (optional)
                </label>
                <input
                  id="feedback-contact"
                  className="hs-mascot-field"
                  maxLength={120}
                  value={draft.contact}
                  onChange={(e) => onDraft({ ...draft, contact: e.target.value })}
                />
              </div>
            )}

            {error && (
              <p id="feedback-error" role="alert" className="hs-mascot-error" style={{ margin: 0 }}>
                {error}
              </p>
            )}

            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
              <button type="submit" className="hs-mascot-send" disabled={busy}>
                {busy ? "Sending…" : "Send"}
              </button>
              <button type="button" className="hs-mascot-link" onClick={onHide}>
                Hide this button
              </button>
              <a className="hs-mascot-link" href="/privacy">
                Privacy
              </a>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
