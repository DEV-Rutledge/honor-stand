"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { call } from "./api";
import { OwnerCard } from "./owner-card";
import { card, input, label } from "@/components/chrome";
import { Button } from "@/components/ui/button";

export function StandForm({
  name: initialName,
  timeZone: initialTz,
}: {
  name: string;
  timeZone: string;
}) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [tz, setTz] = useState(initialTz);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <form
      className={`${card} flex flex-col gap-3`}
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await call("/api/manage/stand", "PUT", { name, timeZone: tz });
        setMsg(r.ok ? "Saved." : r.error);
        if (r.ok) router.refresh();
      }}
    >
      <div>
        <label className={label} htmlFor="sname">
          Stand name
        </label>
        <input
          id="sname"
          className={input}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
        />
      </div>
      <div>
        <label className={label} htmlFor="tz">
          Time zone (for your daily sales)
        </label>
        <input id="tz" className={input} value={tz} onChange={(e) => setTz(e.target.value)} />
        <Button
          type="button"
          variant="link"
          className="px-0"
          onClick={() => setTz(Intl.DateTimeFormat().resolvedOptions().timeZone)}
        >
          Use this phone&apos;s time zone
        </Button>
      </div>
      <Button type="submit" className="self-start">
        Save
      </Button>
      {msg && <p role="status">{msg}</p>}
    </form>
  );
}

export function KeyAndSession({ standName }: { standName: string }) {
  const router = useRouter();
  const [card2, setCard] = useState<{ standId: string; ownerKey: string } | null>(null);
  if (card2) return <OwnerCard {...card2} standName={standName} onDone={() => setCard(null)} />;
  return (
    <div className={`${card} flex flex-col gap-3`}>
      <h2 className="text-lg font-semibold">Owner key</h2>
      <p className="text-sm text-muted-foreground">
        Lost your owner card, or want to sign out every other phone? Make a new key. The old one
        stops working.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          onClick={async () => {
            if (!confirm("Make a new owner key? Every other device will be signed out.")) return;
            const r = await call<{ standId: string; ownerKey: string }>("/api/manage/key", "POST");
            if (r.ok) setCard(r.data);
          }}
        >
          Make a new owner key
        </Button>
        <Button
          variant="outline"
          onClick={async () => {
            await call("/api/owner/signout", "POST");
            router.push("/");
          }}
        >
          Sign out on this device
        </Button>
      </div>
    </div>
  );
}

export function DeleteStand({ name }: { name: string }) {
  const router = useRouter();
  const [confirmText, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <div className={`${card} flex flex-col gap-3 border-[#8a1c14]`}>
      <h2 className="text-lg font-semibold">Delete this stand</h2>
      <p className="text-sm">
        Deletes every product, invoice and your logo, and removes your stand&apos;s name from any
        feedback you sent. Printed labels stop working. Export your sales first if you need them.
      </p>
      <label className={label} htmlFor="del">
        Type <strong>{name}</strong> to confirm
      </label>
      <input
        id="del"
        className={input}
        value={confirmText}
        onChange={(e) => setConfirm(e.target.value)}
        autoComplete="off"
      />
      {error && (
        <p role="alert" className="font-medium text-[#8a1c14]">
          {error}
        </p>
      )}
      <Button
        variant="destructive"
        className="self-start"
        disabled={confirmText.trim() !== name}
        onClick={async () => {
          const r = await call("/api/manage/stand", "DELETE", { confirm: confirmText });
          if (r.ok) router.push("/");
          else setError(r.error);
        }}
      >
        Delete stand
      </Button>
    </div>
  );
}
