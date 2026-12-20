"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { call } from "@/components/client/api";
import { OwnerCard } from "@/components/client/owner-card";
import { input, label } from "@/components/chrome";
import { Button } from "@/components/ui/button";

export function StartForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<{ standId: string; ownerKey: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const r = await call<{ standId: string; ownerKey: string }>("/api/stands", "POST", {
      name,
      timeZone,
    });
    setBusy(false);
    if (r.ok) setMade(r.data);
    else setError(r.error);
  }

  if (made)
    return (
      <OwnerCard {...made} standName={name.trim()} onDone={() => router.push("/manage/products")} />
    );

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <div>
        <label htmlFor="stand-name" className={label}>
          Stand name
        </label>
        <input
          id="stand-name"
          className={input}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
          placeholder="Sunny Acres Farm Stand"
          autoComplete="organization"
        />
      </div>
      {error && (
        <p role="alert" className="font-medium text-[#8a1c14]">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" className="self-start" disabled={busy}>
        {busy ? "Starting…" : "Start my stand"}
      </Button>
    </form>
  );
}
