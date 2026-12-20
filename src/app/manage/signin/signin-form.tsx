"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { call } from "@/components/client/api";
import { input, label } from "@/components/chrome";
import { Button } from "@/components/ui/button";

export function SigninForm() {
  const router = useRouter();
  const [key, setKey] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function signIn(credential: string) {
    const r = await call("/api/owner/signin", "POST", { credential: credential.trim() });
    if (r.ok) router.push("/manage");
    else setError(r.error);
  }

  // The owner card's QR code carries the key after "#", which never reaches the server's logs.
  useEffect(() => {
    const m = /[#&]k=([^&]+)/.exec(window.location.hash);
    if (!m) return;
    history.replaceState(null, "", window.location.pathname);
    call("/api/owner/signin", "POST", { credential: decodeURIComponent(m[1]!).trim() }).then(
      (r) => {
        if (r.ok) router.push("/manage");
        else setError(r.error);
      },
    );
  }, [router]);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        void signIn(key);
      }}
    >
      <div>
        <label htmlFor="owner-key" className={label}>
          Owner key
        </label>
        <textarea
          id="owner-key"
          rows={3}
          className={`${input} py-2 font-mono`}
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder="Paste the key from your owner card"
          autoComplete="off"
        />
      </div>
      {error && (
        <p role="alert" className="font-medium text-[#8a1c14]">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" className="self-start">
        Sign in
      </Button>
    </form>
  );
}
