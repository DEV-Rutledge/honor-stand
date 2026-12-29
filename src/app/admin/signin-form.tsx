"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { call } from "@/components/client/api";
import { input, label } from "@/components/chrome";
import { Button } from "@/components/ui/button";

export function AdminSigninForm() {
  const router = useRouter();
  const [key, setKey] = useState("");
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e: FormEvent) => {
        e.preventDefault();
        const r = await call("/api/admin/signin", "POST", { key });
        if (r.ok) router.push("/admin/feedback");
        else setError(r.error);
      }}
    >
      <div>
        <label htmlFor="admin-key" className={label}>
          Admin key
        </label>
        <input
          id="admin-key"
          type="password"
          className={input}
          value={key}
          onChange={(e) => setKey(e.target.value)}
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
