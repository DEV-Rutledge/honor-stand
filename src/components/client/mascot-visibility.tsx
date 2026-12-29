"use client";

import { useSyncExternalStore } from "react";
import { card } from "@/components/chrome";
import { MASCOT_EVENT, MASCOT_HIDDEN_KEY } from "@/lib/feedback";

function shownNow(): boolean {
  try {
    return localStorage.getItem(MASCOT_HIDDEN_KEY) !== "1";
  } catch {
    return true;
  }
}

function subscribe(onStoreChange: () => void) {
  window.addEventListener(MASCOT_EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener(MASCOT_EVENT, onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

export function MascotVisibility() {
  const shown = useSyncExternalStore(subscribe, shownNow, () => true);

  return (
    <div className={`${card} flex flex-col gap-3`}>
      <h2 className="text-lg font-semibold">Feedback button</h2>
      <p className="text-sm text-muted-foreground">
        The farm-stand helper sits in the corner so you can send Ryan an idea or a problem. Hiding
        it only affects this device.
      </p>
      <label className="inline-flex min-h-11 items-center gap-2">
        <input
          type="checkbox"
          checked={shown}
          onChange={(e) => {
            const next = e.target.checked;
            try {
              if (next) localStorage.removeItem(MASCOT_HIDDEN_KEY);
              else localStorage.setItem(MASCOT_HIDDEN_KEY, "1");
            } catch {
              /* private mode */
            }
            window.dispatchEvent(new Event(MASCOT_EVENT));
          }}
        />
        Show the feedback button
      </label>
    </div>
  );
}
