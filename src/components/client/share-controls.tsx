"use client";

import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";

export function ShareControls({
  title,
  text,
  url,
  showCopyText = false,
}: {
  title: string;
  text: string;
  url: string;
  showCopyText?: boolean;
}) {
  const [status, setStatus] = useState<string | null>(null);
  const [fallback, setFallback] = useState(false);
  const canShare = useSyncExternalStore(
    () => () => undefined,
    () => typeof navigator.share === "function",
    () => false,
  );

  async function copy(value: string, ok: string) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("no clipboard");
      await navigator.clipboard.writeText(value);
      setFallback(false);
      setStatus(ok);
    } catch {
      setFallback(true);
      setStatus("Copy this link");
    }
  }

  async function share() {
    if (!navigator.share) return copy(url, "Link copied");
    try {
      await navigator.share({ title, text, url });
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      await copy(url, "Link copied");
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {canShare && (
          <Button type="button" className="h-11" onClick={() => void share()} aria-label="Share">
            Share
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          className="h-11"
          onClick={() => void copy(url, "Link copied")}
          aria-label="Copy link"
        >
          Copy link
        </Button>
        {showCopyText && (
          <Button
            type="button"
            variant="outline"
            className="h-11"
            onClick={() => void copy(text, "Text copied")}
            aria-label="Copy text"
          >
            Copy text
          </Button>
        )}
      </div>
      {status && (
        <p role="status" className="text-sm font-medium">
          {status}
        </p>
      )}
      {fallback && (
        <label className="flex flex-col gap-1 text-sm">
          Live link
          <input className="min-h-11 rounded-md border bg-card px-3" readOnly value={url} />
        </label>
      )}
    </div>
  );
}
