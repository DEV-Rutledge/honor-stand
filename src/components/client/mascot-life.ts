"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import {
  beatDurationMs,
  bottomBarLift,
  clampWander,
  easeInOut,
  faceForTravel,
  lerp,
  nextWanderTarget,
  wanderRange,
  type MascotBeat,
} from "@/lib/mascot-motion";

type LifeState = {
  x: number;
  face: 1 | -1;
  beat: MascotBeat;
  paused: boolean;
  lift: number;
};

const REST: LifeState = { x: 0, face: 1, beat: "stand", paused: false, lift: 0 };

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function collectBottomBars(): Array<{ top: number; bottom: number; height: number }> {
  const bars: Array<{ top: number; bottom: number; height: number }> = [];
  const nodes = document.body.querySelectorAll("*");
  for (const node of nodes) {
    if (!(node instanceof HTMLElement)) continue;
    if (node.closest("[data-testid='feedback-mascot'], .hs-mascot-layer")) continue;
    const style = getComputedStyle(node);
    if (style.position !== "fixed" && style.position !== "sticky") continue;
    if (style.visibility === "hidden" || style.display === "none") continue;
    const rect = node.getBoundingClientRect();
    bars.push({ top: rect.top, bottom: rect.bottom, height: rect.height });
  }
  return bars;
}

export function useMascotLife(
  buttonRef: RefObject<HTMLButtonElement | null>,
  desktop: boolean,
  sheetOpen: boolean,
  enabled: boolean,
): LifeState {
  const [life, setLife] = useState<LifeState>(REST);
  const lifeRef = useRef(REST);

  useEffect(() => {
    const button = buttonRef.current;
    if (!enabled || !button) return;

    let raf = 0;
    let timer = 0;
    let walkFrom = 0;
    let walkTo = 0;
    let walkStart = 0;
    let walkMs = 0;
    let remainingWalk = 0;
    let stopped = false;
    let firstStand = true;

    const paint = (next: LifeState) => {
      button.style.setProperty("--hs-mascot-x", `${next.x}px`);
      button.style.setProperty("--hs-mascot-face", String(next.face));
      button.style.setProperty("--hs-mascot-lift", `${next.lift}px`);
      button.dataset.motion = next.paused ? "paused" : next.beat;
    };

    const apply = (partial: Partial<LifeState>) => {
      const merged = { ...lifeRef.current, ...partial };
      const beatChanged =
        merged.beat !== lifeRef.current.beat ||
        merged.paused !== lifeRef.current.paused ||
        merged.face !== lifeRef.current.face ||
        merged.lift !== lifeRef.current.lift;
      lifeRef.current = merged;
      paint(merged);
      if (beatChanged) setLife(merged);
    };

    const measureLift = () => {
      apply({ lift: bottomBarLift(window.innerHeight, collectBottomBars()) });
    };

    const clearTimers = () => {
      if (raf) cancelAnimationFrame(raf);
      if (timer) window.clearTimeout(timer);
      raf = 0;
      timer = 0;
    };

    const schedule = (beat: MascotBeat) => {
      timer = window.setTimeout(() => tick(beat), beatDurationMs(beat));
    };

    const finishWalk = () => {
      remainingWalk = 0;
      apply({ x: clampWander(walkTo, wanderRange(desktop)), beat: "sit" });
      schedule("sit");
    };

    const stepWalk = (now: number) => {
      if (stopped || lifeRef.current.paused) return;
      const t = walkMs <= 0 ? 1 : (now - walkStart) / walkMs;
      const x = clampWander(lerp(walkFrom, walkTo, easeInOut(t)), wanderRange(desktop));
      apply({ x, beat: "walk" });
      if (t < 1) raf = requestAnimationFrame(stepWalk);
      else finishWalk();
    };

    const startWalk = (duration = beatDurationMs("walk")) => {
      const max = wanderRange(desktop);
      walkFrom = lifeRef.current.x;
      walkTo = nextWanderTarget(walkFrom, max);
      walkMs = duration;
      remainingWalk = duration;
      walkStart = performance.now();
      apply({ face: faceForTravel(walkFrom, walkTo), beat: "walk" });
      raf = requestAnimationFrame(stepWalk);
    };

    const tick = (after: MascotBeat) => {
      if (stopped || lifeRef.current.paused) return;
      if (after === "walk") {
        apply({ beat: "sit" });
        schedule("sit");
        return;
      }
      if (after === "sit") {
        apply({ beat: "stand" });
        schedule("stand");
        return;
      }
      if (!firstStand && Math.random() < 0.45) {
        apply({ beat: "sit" });
        schedule("sit");
        return;
      }
      firstStand = false;
      startWalk();
    };

    const pause = () => {
      if (lifeRef.current.beat === "walk" && walkMs > 0) {
        remainingWalk = Math.max(0, walkMs - (performance.now() - walkStart));
      }
      clearTimers();
      apply({ paused: true });
    };

    const resume = () => {
      if (stopped || prefersReducedMotion() || document.hidden || sheetOpen) return;
      apply({ paused: false });
      if (lifeRef.current.beat === "walk" && remainingWalk > 80) {
        walkFrom = lifeRef.current.x;
        walkMs = remainingWalk;
        walkStart = performance.now();
        raf = requestAnimationFrame(stepWalk);
        return;
      }
      apply({ beat: "stand" });
      schedule("stand");
    };

    const syncPause = () => {
      const shouldPause = prefersReducedMotion() || document.hidden || sheetOpen;
      if (shouldPause) {
        pause();
        if (prefersReducedMotion() || sheetOpen) {
          apply({ x: 0, face: 1, beat: "stand", paused: true });
        }
        return;
      }
      resume();
    };

    measureLift();
    apply({ ...REST, lift: lifeRef.current.lift });

    if (prefersReducedMotion() || sheetOpen || document.hidden) {
      apply({ paused: true, x: 0, face: 1, beat: "stand" });
    } else {
      schedule("stand");
    }

    const motionMq = window.matchMedia("(prefers-reduced-motion: reduce)");
    motionMq.addEventListener("change", syncPause);
    document.addEventListener("visibilitychange", syncPause);
    window.addEventListener("resize", measureLift);

    return () => {
      stopped = true;
      clearTimers();
      motionMq.removeEventListener("change", syncPause);
      document.removeEventListener("visibilitychange", syncPause);
      window.removeEventListener("resize", measureLift);
    };
  }, [buttonRef, desktop, sheetOpen, enabled]);

  return life;
}
