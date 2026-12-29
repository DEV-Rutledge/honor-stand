/** Modest leftward wander from the bottom-right rest spot, in CSS pixels. */
export const MASCOT_WANDER_PX = { phone: 40, desktop: 56 } as const;

export type MascotBeat = "stand" | "walk" | "sit";

export function wanderRange(desktop: boolean): number {
  return desktop ? MASCOT_WANDER_PX.desktop : MASCOT_WANDER_PX.phone;
}

export function clampWander(x: number, max: number): number {
  if (max <= 0) return 0;
  return Math.min(0, Math.max(-max, x));
}

/** Pick a nearby x that is at least 12px away so a walk is visible. */
export function nextWanderTarget(
  current: number,
  max: number,
  rand: () => number = Math.random,
): number {
  const span = Math.max(12, max);
  const from = clampWander(current, span);
  for (let i = 0; i < 8; i++) {
    const candidate = clampWander(-rand() * span, span);
    if (Math.abs(candidate - from) >= 12) return candidate;
  }
  return from <= -span / 2 ? 0 : -span;
}

export function faceForTravel(from: number, to: number): 1 | -1 {
  return to < from ? -1 : 1;
}

export function beatDurationMs(beat: MascotBeat, rand: () => number = Math.random): number {
  if (beat === "walk") return Math.round(1400 + rand() * 1200);
  if (beat === "sit") return Math.round(2200 + rand() * 2000);
  return Math.round(3200 + rand() * 3800);
}

export function easeInOut(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2;
}

export function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

/**
 * Height of a sticky or fixed bar sitting on the bottom edge, so the mascot
 * can rest above it. Ignores the mascot and the feedback sheet.
 */
export function bottomBarLift(
  viewportHeight: number,
  bars: ReadonlyArray<{ top: number; bottom: number; height: number }>,
): number {
  let lift = 0;
  for (const bar of bars) {
    if (bar.height < 24 || bar.height > viewportHeight * 0.45) continue;
    if (bar.bottom < viewportHeight - 8) continue;
    if (bar.top >= viewportHeight - 8) continue;
    lift = Math.max(lift, Math.round(viewportHeight - bar.top));
  }
  return lift;
}
