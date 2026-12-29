"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { call } from "./api";
import { card } from "@/components/chrome";
import { Button } from "@/components/ui/button";
import type { SetupProgress } from "@/lib/setup";

export function SetupChecklist({ progress }: { progress: SetupProgress }) {
  const router = useRouter();
  const [hidden, setHidden] = useState(false);
  if (hidden || !progress.showChecklist) return null;
  const remaining = progress.steps.filter((s) => !s.done && !s.skipped);
  return (
    <section className={`${card} flex flex-col gap-3`} aria-labelledby="setup-check">
      <h2 id="setup-check" className="text-xl font-semibold">
        Finish setting up your stand · {progress.doneCount} of {progress.total} done
      </h2>
      <ul className="flex flex-col gap-1">
        {remaining.map((s) => (
          <li key={s.id}>
            <Link
              className="inline-flex min-h-11 items-center text-primary underline underline-offset-4"
              href="/manage/setup"
            >
              {s.title}
            </Link>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-3">
        <Link
          href="/manage/setup"
          className="inline-flex h-12 items-center rounded-lg bg-primary px-5 font-medium text-primary-foreground"
        >
          Continue setup
        </Link>
        <Button
          variant="outline"
          className="h-12"
          onClick={async () => {
            const r = await call("/api/manage/setup", "POST", { action: "dismiss" });
            if (r.ok) {
              setHidden(true);
              router.refresh();
            }
          }}
        >
          Hide setup checklist
        </Button>
      </div>
    </section>
  );
}
