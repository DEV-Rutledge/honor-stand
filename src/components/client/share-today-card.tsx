"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { call } from "./api";
import { ShareControls } from "./share-controls";
import { card } from "@/components/chrome";
import { shareTitle, smsShareText, type LivePublic } from "@/lib/live";

export function ShareTodayCard({
  slug,
  standName,
  origin,
  live,
}: {
  slug: string;
  standName: string;
  origin: string;
  live: LivePublic;
}) {
  const router = useRouter();
  const [showCounts, setShowCounts] = useState(live.showCounts);
  const [closed, setClosed] = useState(live.closed);
  const [error, setError] = useState<string | null>(null);
  const url = `${origin}/s/${slug}/today?v=${live.version}`;
  const text = smsShareText({ standName, closed, items: live.items, url });
  const image = `${origin}/s/${slug}/today/opengraph-image?v=${live.version}`;

  async function save(next: { showCounts: boolean; closed: boolean }) {
    setError(null);
    const r = await call("/api/manage/live", "PUT", next);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    router.refresh();
  }

  return (
    <section
      className={`${card} flex flex-col gap-3`}
      aria-labelledby="share-today"
      data-testid="share-today"
    >
      <h2 id="share-today" className="text-xl font-semibold">
        Share today&apos;s stand
      </h2>
      <p className="text-sm text-muted-foreground">
        Post this link on Facebook or text it to neighbors. Share again later for a fresh preview.
      </p>
      <p className="break-all text-sm" data-testid="live-link">
        {url}
      </p>
      {/* eslint-disable-next-line @next/next/no-img-element -- share card preview from this site */}
      <img
        src={image}
        alt={`Share card preview for ${standName}`}
        className="w-full max-w-md rounded-md border"
        width={1200}
        height={630}
      />
      <ShareControls title={shareTitle(standName)} text={text} url={url} showCopyText />
      <label className="flex min-h-11 items-center gap-2">
        <input
          type="checkbox"
          className="size-5 accent-primary"
          checked={showCounts}
          onChange={(e) => {
            const next = e.target.checked;
            setShowCounts(next);
            void save({ showCounts: next, closed });
          }}
        />
        Show exact counts on the live page
      </label>
      <p className="text-sm text-muted-foreground">
        Turn off if you&apos;d rather not show how many are left.
      </p>
      <label className="flex min-h-11 items-center gap-2">
        <input
          type="checkbox"
          className="size-5 accent-primary"
          checked={closed}
          onChange={(e) => {
            const next = e.target.checked;
            setClosed(next);
            void save({ showCounts, closed: next });
          }}
        />
        Stand is closed right now
      </label>
      <p className="text-sm text-muted-foreground">
        Shows &apos;closed&apos; on your live link. Your checkout page doesn&apos;t change.
      </p>
      {error && (
        <p role="alert" className="font-medium text-[#8a1c14]">
          {error}
        </p>
      )}
    </section>
  );
}
