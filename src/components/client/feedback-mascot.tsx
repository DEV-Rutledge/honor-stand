"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { EMPTY_DRAFT, type FeedbackDraft } from "./feedback-sheet";
import { MASCOT_DISPLAY, MascotImage } from "./mascot-image";
import { MASCOT_EVENT, MASCOT_HIDDEN_KEY } from "@/lib/feedback";
import "./feedback-mascot.css";

const FeedbackSheet = dynamic(() => import("./feedback-sheet").then((m) => m.FeedbackSheet), {
  ssr: false,
});

function hiddenNow(): boolean {
  try {
    return localStorage.getItem(MASCOT_HIDDEN_KEY) === "1";
  } catch {
    return false;
  }
}

function subscribeHidden(onStoreChange: () => void) {
  window.addEventListener(MASCOT_EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener(MASCOT_EVENT, onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

function subscribeDesktop(onStoreChange: () => void) {
  const mq = window.matchMedia("(min-width: 768px)");
  mq.addEventListener("change", onStoreChange);
  return () => mq.removeEventListener("change", onStoreChange);
}

export function FeedbackMascot() {
  const pathname = usePathname();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const hidden = useSyncExternalStore(subscribeHidden, hiddenNow, () => false);
  const desktop = useSyncExternalStore(
    subscribeDesktop,
    () => window.matchMedia("(min-width: 768px)").matches,
    () => false,
  );
  const [open, setOpen] = useState(false);
  const [happy, setHappy] = useState(false);
  const [draft, setDraft] = useState<FeedbackDraft>(EMPTY_DRAFT);

  const close = useCallback(() => {
    setOpen(false);
    buttonRef.current?.focus();
  }, []);

  const hide = useCallback(() => {
    try {
      localStorage.setItem(MASCOT_HIDDEN_KEY, "1");
    } catch {
      /* private mode */
    }
    window.dispatchEvent(new Event(MASCOT_EVENT));
    setOpen(false);
  }, []);

  if (hidden) return null;

  const size = desktop ? MASCOT_DISPLAY.desktop : MASCOT_DISPLAY.phone;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label="Send feedback or request a feature"
        aria-haspopup="dialog"
        aria-expanded={open}
        data-testid="feedback-mascot"
        onClick={() => {
          setOpen(true);
          setHappy(true);
        }}
        className="hs-mascot-btn"
        style={{
          width: size,
          height: size,
          minWidth: 44,
          minHeight: 44,
          bottom: "calc(16px + env(safe-area-inset-bottom))",
        }}
      >
        <MascotImage pose={open || happy ? "happy" : "idle"} size={size} />
      </button>
      {open && (
        <FeedbackSheet
          draft={draft}
          onDraft={setDraft}
          pagePath={pathname}
          onClose={() => {
            close();
            const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            if (reduce) setHappy(false);
            else window.setTimeout(() => setHappy(false), 2000);
          }}
          onHide={hide}
        />
      )}
    </>
  );
}
