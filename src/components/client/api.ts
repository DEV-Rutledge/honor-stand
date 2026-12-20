"use client";

/** Calls this site's JSON API. Returns data or a plain-language error. */
export async function call<T = unknown>(
  url: string,
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  body?: unknown,
): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const res = await fetch(url, {
      method,
      headers: body instanceof Blob ? {} : { "Content-Type": "application/json" },
      body: body instanceof Blob ? body : body === undefined ? undefined : JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) return { ok: false, error: data.error ?? "Something went wrong. Try again." };
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, error: "No connection. Check your signal and try again." };
  }
}
