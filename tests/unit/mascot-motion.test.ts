import { describe, expect, it } from "vitest";
import {
  beatDurationMs,
  bottomBarLift,
  clampWander,
  easeInOut,
  faceForTravel,
  nextWanderTarget,
  wanderRange,
} from "@/lib/mascot-motion";

describe("mascot wander", () => {
  it("keeps a modest range near the right corner", () => {
    expect(wanderRange(false)).toBe(40);
    expect(wanderRange(true)).toBe(56);
    expect(clampWander(12, 40)).toBe(0);
    expect(clampWander(-80, 40)).toBe(-40);
    expect(clampWander(-18, 40)).toBe(-18);
  });

  it("picks a nearby target and faces the direction of travel", () => {
    const target = nextWanderTarget(0, 40, () => 0.9);
    expect(target).toBeLessThanOrEqual(-12);
    expect(target).toBeGreaterThanOrEqual(-40);
    expect(faceForTravel(0, -24)).toBe(-1);
    expect(faceForTravel(-24, 0)).toBe(1);
  });

  it("uses gentle randomized beat lengths", () => {
    expect(beatDurationMs("walk", () => 0)).toBe(1400);
    expect(beatDurationMs("sit", () => 1)).toBe(4200);
    expect(beatDurationMs("stand", () => 0.5)).toBe(5100);
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(0.5)).toBe(0.5);
  });
});

describe("sticky bar lift", () => {
  it("raises the mascot above a bottom bar and ignores short or tall overlays", () => {
    expect(
      bottomBarLift(800, [
        { top: 736, bottom: 800, height: 64 },
        { top: 0, bottom: 800, height: 800 },
        { top: 790, bottom: 800, height: 10 },
      ]),
    ).toBe(64);
    expect(bottomBarLift(800, [{ top: 200, bottom: 280, height: 80 }])).toBe(0);
  });
});
