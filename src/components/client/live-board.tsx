"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ShareControls } from "./share-controls";
import { Button } from "@/components/ui/button";
import {
  LIVE_IDLE_MS,
  LIVE_POLL_MS,
  shareTitle,
  smsShareText,
  updatedAgo,
  type LivePublic,
} from "@/lib/live";
import { formatCents } from "@/lib/money";
import { groupStandSections, shouldSkipSections } from "@/lib/stand-sections";

export function LiveBoard({
  slug,
  standName,
  initial,
  demoBanner,
  payHref,
  origin,
}: {
  slug: string;
  standName: string;
  initial: LivePublic;
  demoBanner?: string | null;
  payHref: string;
  origin: string;
}) {
  const [live, setLive] = useState(initial);
  const [paused, setPaused] = useState(false);
  const [announce, setAnnounce] = useState("");
  const [ago, setAgo] = useState(() => updatedAgo(initial.changedAt));
  const [loadError, setLoadError] = useState(false);
  const lastActive = useRef(0);
  const snapshot = useRef(initial);

  const shareUrl = `${origin}/s/${slug}/today?v=${live.version}`;
  const text = smsShareText({
    standName,
    closed: live.closed,
    items: live.items,
    url: shareUrl,
  });

  const apply = useCallback((next: LivePublic) => {
    const prev = snapshot.current;
    if (next.version === prev.version) return;
    const newlySold = next.items.find(
      (item) =>
        item.availability === "sold_out" &&
        prev.items.find((p) => p.id === item.id)?.availability !== "sold_out",
    );
    snapshot.current = next;
    setLive(next);
    setAgo(updatedAgo(next.changedAt));
    setLoadError(false);
    if (newlySold) setAnnounce(`${newlySold.name} is now sold out`);
    else setAnnounce("The stand list was updated");
  }, []);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/s/${slug}/today`, { cache: "no-store" });
      if (!res.ok) {
        setLoadError(true);
        return;
      }
      apply((await res.json()) as LivePublic);
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, [apply, slug]);

  useEffect(() => {
    const t = setInterval(() => setAgo(updatedAgo(live.changedAt)), 30_000);
    return () => clearInterval(t);
  }, [live.changedAt]);

  useEffect(() => {
    lastActive.current = Date.now();
    const mark = () => {
      lastActive.current = Date.now();
      if (paused) {
        setPaused(false);
        void refresh();
      }
    };
    window.addEventListener("pointerdown", mark);
    window.addEventListener("keydown", mark);
    window.addEventListener("scroll", mark, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", mark);
      window.removeEventListener("keydown", mark);
      window.removeEventListener("scroll", mark);
    };
  }, [paused, refresh]);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastActive.current >= LIVE_IDLE_MS) {
        setPaused(true);
        return;
      }
      void refresh();
    };
    const onVis = () => {
      if (document.visibilityState === "visible") {
        lastActive.current = Date.now();
        setPaused(false);
        void refresh();
      }
    };
    const timer = setInterval(tick, LIVE_POLL_MS);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [refresh]);

  const inStock = live.items.filter((i) => i.availability !== "sold_out");
  const sold = live.items.filter((i) => i.availability === "sold_out");
  const allSold = live.items.length > 0 && inStock.length === 0;
  const grouped = !shouldSkipSections(
    live.items.map((i) => ({
      ...i,
      soldOut: i.availability === "sold_out",
    })),
  );
  const sections = grouped
    ? groupStandSections(
        live.items.map((i) => ({
          ...i,
          soldOut: i.availability === "sold_out",
        })),
      )
    : [];

  return (
    <div className="flex flex-col gap-4">
      {demoBanner && (
        <p
          role="status"
          className="rounded-lg border-2 border-primary px-4 py-3 text-base font-medium"
        >
          {demoBanner}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <time dateTime={live.changedAt} data-testid="live-updated">
          {ago}
        </time>
        {!paused && (
          <span className="inline-flex items-center gap-1 font-medium" data-testid="live-dot">
            <span className="size-2 rounded-full bg-primary" aria-hidden />
            Live
          </span>
        )}
      </div>
      {paused && (
        <p className="rounded-lg border px-4 py-3">
          Updates paused. Tap to refresh.{" "}
          <Button
            type="button"
            variant="outline"
            className="ml-2 h-11"
            aria-label="Refresh"
            onClick={() => {
              lastActive.current = Date.now();
              setPaused(false);
              void refresh();
            }}
          >
            Refresh
          </Button>
        </p>
      )}
      {live.closed && (
        <p role="status" className="rounded-lg border-2 px-4 py-3 text-base font-medium">
          The stand is closed right now.
        </p>
      )}
      {allSold && !live.closed && (
        <p className="text-base font-medium">Sold out for today. Check back tomorrow.</p>
      )}
      {live.items.length === 0 ? (
        <p>Nothing is listed right now. Check back soon.</p>
      ) : grouped ? (
        <div className="flex flex-col gap-5" data-testid="live-sections">
          {sections.map((section) => (
            <section key={section.key} aria-labelledby={`live-${section.key}`}>
              <h2 id={`live-${section.key}`} className="mb-2 text-xl font-semibold">
                {section.label}
                {section.soldOut ? " · Sold out" : ""}
              </h2>
              <ul className="flex flex-col gap-3" aria-label={section.label}>
                {section.items.map((item) => (
                  <LiveRow key={item.id} item={item} closed={live.closed} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <ul className="flex flex-col gap-3" aria-label="At the stand today">
          {inStock.map((item) => (
            <LiveRow key={item.id} item={item} closed={live.closed} />
          ))}
          {sold.length > 0 && (
            <li className="pt-2 text-sm font-semibold" aria-hidden={false}>
              Sold out
            </li>
          )}
          {sold.map((item) => (
            <LiveRow key={item.id} item={item} closed={live.closed} />
          ))}
        </ul>
      )}
      {loadError && (
        <p role="status" className="text-sm">
          We couldn&apos;t load the stand right now. Try again.
        </p>
      )}
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
      <ShareControls title={shareTitle(standName)} text={text} url={shareUrl} />
      {!live.closed && (
        <Link
          href={payHref}
          className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4"
        >
          At the stand? Pay here
        </Link>
      )}
      <noscript>
        <a className="underline" href={`/s/${slug}/today`}>
          Refresh
        </a>
      </noscript>
    </div>
  );
}

function LiveRow({ item, closed }: { item: LivePublic["items"][number]; closed: boolean }) {
  const letter = item.name.trim().charAt(0).toUpperCase() || "?";
  return (
    <li
      className={`flex min-h-14 items-center gap-3 rounded-lg border bg-card p-3 ${closed ? "opacity-60" : ""}`}
      data-testid={`live-item-${item.id}`}
    >
      {item.hasPhoto ? (
        // eslint-disable-next-line @next/next/no-img-element -- item photo served from this site
        <img
          src={`/api/item-photo/${item.id}?v=${encodeURIComponent(item.photoVersion ?? "")}`}
          alt=""
          className="size-16 shrink-0 rounded-md object-cover"
        />
      ) : (
        <span
          className="flex size-16 shrink-0 items-center justify-center rounded-md bg-primary text-xl font-semibold text-primary-foreground"
          aria-hidden
        >
          {letter}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-lg font-semibold">{item.name}</p>
        <p>{formatCents(item.priceCents)}</p>
        {item.note && <p className="text-sm text-muted-foreground">{item.note}</p>}
      </div>
      {!closed && (
        <p className="shrink-0 text-sm font-semibold" data-testid={`avail-${item.id}`}>
          {item.label}
        </p>
      )}
    </li>
  );
}
