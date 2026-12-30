import { describe, expect, it } from "vitest";
import {
  groupStandSections,
  parseSectionParam,
  resolveSection,
  sectionAccessibleName,
  shouldSkipSections,
  STAND_SECTIONS,
} from "@/lib/stand-sections";

describe("stand sections", () => {
  it("puts uncategorized items under Other and keeps the fixed order", () => {
    expect(resolveSection({ category: null }).key).toBe("other");
    expect(resolveSection({ category: "" }).label).toBe("Other");
    expect(STAND_SECTIONS.map((s) => s.id)).toEqual([
      "meats",
      "dairy",
      "eggs",
      "produce",
      "baked",
      "plants",
      "other",
    ]);
    expect(STAND_SECTIONS.find((s) => s.id === "plants")?.icons.webp[192]).toContain("crate-empty");
  });

  it("groups custom labels after the fixed list and before Other", () => {
    const grouped = groupStandSections([
      { category: "other", soldOut: false },
      { category: "custom", categoryLabel: "Honey", soldOut: false },
      { category: "eggs", soldOut: false },
      { category: "meats", soldOut: false },
    ]);
    expect(grouped.map((s) => s.label)).toEqual(["Meats", "Eggs", "Honey", "Other"]);
  });

  it("hides empty sections and sorts fully sold-out sections last", () => {
    const grouped = groupStandSections([
      { category: "eggs", soldOut: true },
      { category: "produce", soldOut: false },
      { category: "meats", soldOut: true },
    ]);
    expect(grouped.map((s) => s.key)).toEqual(["produce", "meats", "eggs"]);
    expect(grouped.find((s) => s.key === "dairy")).toBeUndefined();
  });

  it("skips the stall step for tiny or single-section stands, counting every item", () => {
    const six = Array.from({ length: 6 }, () => ({ category: "eggs", soldOut: true }));
    expect(shouldSkipSections(six)).toBe(true);
    const sevenSame = Array.from({ length: 7 }, () => ({ category: "eggs", soldOut: false }));
    expect(shouldSkipSections(sevenSame)).toBe(true);
    const sevenMixed = [
      ...Array.from({ length: 6 }, () => ({ category: "eggs", soldOut: false })),
      { category: "produce", soldOut: true },
    ];
    expect(shouldSkipSections(sevenMixed)).toBe(false);
  });

  it("names tiles for assistive tech and parses deep links", () => {
    expect(sectionAccessibleName({ label: "Eggs", count: 3, soldOut: false })).toBe("Eggs, 3 items");
    expect(sectionAccessibleName({ label: "Eggs", count: 1, soldOut: false })).toBe("Eggs, 1 item");
    expect(sectionAccessibleName({ label: "Eggs", count: 3, soldOut: true })).toBe("Eggs, sold out");
    expect(parseSectionParam("eggs")).toBe("eggs");
    expect(parseSectionParam("custom:Honey")).toBe("custom:Honey");
    expect(parseSectionParam("nope")).toBeNull();
  });
});
