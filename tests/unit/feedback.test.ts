import { afterEach, describe, expect, it } from "vitest";
import { adminConfigured, adminCookieValid, adminKeyMatches, mintAdminCookie } from "@/lib/admin";
import { allowOwnerPath, cleanFeedbackText } from "@/lib/feedback";
import {
  deleteFeedback,
  feedbackCsv,
  listFeedback,
  submitOwnerFeedback,
  updateFeedback,
} from "@/services/feedback";
import { createStand, deleteStand } from "@/services/stands";
import { freshDb } from "./db";

const ADMIN_KEY = "unit-admin-key-honor-stand-32chars";

afterEach(() => {
  delete process.env.HONOR_STAND_ADMIN_KEY;
});

async function stand(db: Awaited<ReturnType<typeof freshDb>>, name = "Feedback Farm") {
  return createStand(db, { name, timeZone: "America/Chicago", clientId: "9.9.9.9" });
}

describe("feedback cleaning and paths", () => {
  it("normalizes line endings, drops controls, and collapses extra blank lines", () => {
    expect(cleanFeedbackText("  hi\r\nthere\u0007\n\n\n\n\nend  ")).toBe("hi\nthere\n\n\nend");
  });

  it("keeps only allowlisted owner paths", () => {
    expect(allowOwnerPath("/manage/payments?x=1")).toBe("/manage/payments");
    expect(allowOwnerPath("/s/sunny")).toBeNull();
    expect(allowOwnerPath("/manage/signin")).toBeNull();
  });
});

describe("owner feedback", () => {
  it("stores a submission from the session stand and drops contact without consent", async () => {
    const db = await freshDb();
    const { stand: s } = await stand(db);
    await submitOwnerFeedback(
      db,
      s,
      {
        kind: "idea",
        tierPref: "free",
        message: "Add a weekly sales email",
        contactOk: false,
        contact: "farmer@example.com",
        pagePath: "/manage/payments",
      },
      "1.1.1.1",
    );
    const rows = await listFeedback(db, {});
    expect(rows).toHaveLength(1);
    expect(rows[0]!.standId).toBe(s.id);
    expect(rows[0]!.standName).toBe(s.name);
    expect(rows[0]!.status).toBe("new");
    expect(rows[0]!.contactOk).toBe(false);
    expect(rows[0]!.contact).toBeNull();
    expect(rows[0]!.pagePath).toBe("/manage/payments");
  });

  it("stores contact only with consent", async () => {
    const db = await freshDb();
    const { stand: s } = await stand(db);
    await submitOwnerFeedback(
      db,
      s,
      {
        kind: "problem",
        message: "The print page is confusing",
        contactOk: true,
        contact: "555-0100",
      },
      "1.1.1.1",
    );
    const rows = await listFeedback(db, {});
    expect(rows[0]!.contact).toBe("555-0100");
  });

  it("rejects short, long, and invalid types", async () => {
    const db = await freshDb();
    const { stand: s } = await stand(db);
    await expect(
      submitOwnerFeedback(db, s, { kind: "idea", message: "no" }, "1.1.1.1"),
    ).rejects.toThrow();
    await expect(
      submitOwnerFeedback(db, s, { kind: "idea", message: "x".repeat(2001) }, "1.1.1.1"),
    ).rejects.toThrow();
    await expect(
      submitOwnerFeedback(db, s, { kind: "other", message: "hello there" }, "1.1.1.1"),
    ).rejects.toThrow();
  });

  it("does not store honeypot submissions", async () => {
    const db = await freshDb();
    const { stand: s } = await stand(db);
    const r = await submitOwnerFeedback(
      db,
      s,
      { kind: "idea", message: "Buy my product now", website: "https://spam.example" },
      "1.1.1.1",
    );
    expect(r.stored).toBe(false);
    expect(await listFeedback(db, {})).toHaveLength(0);
  });

  it("stores a duplicate message from the same stand once within 10 minutes", async () => {
    const db = await freshDb();
    const { stand: s } = await stand(db);
    const body = { kind: "praise" as const, message: "Love the daily tally" };
    await submitOwnerFeedback(db, s, body, "1.1.1.1");
    await submitOwnerFeedback(db, s, body, "1.1.1.1");
    expect(await listFeedback(db, {})).toHaveLength(1);
  });

  it("rate-limits a stand after 5 notes in an hour", async () => {
    const db = await freshDb();
    const { stand: s } = await stand(db);
    for (let i = 0; i < 5; i++) {
      await submitOwnerFeedback(
        db,
        s,
        { kind: "idea", message: `Idea number ${i} please` },
        "2.2.2.2",
      );
    }
    await expect(
      submitOwnerFeedback(db, s, { kind: "idea", message: "One more idea please" }, "2.2.2.2"),
    ).rejects.toThrow(/several notes/);
  });

  it("clears stand name and contact when the stand is deleted", async () => {
    const db = await freshDb();
    const { stand: s } = await stand(db);
    await submitOwnerFeedback(
      db,
      s,
      { kind: "idea", message: "Keep this note", contactOk: true, contact: "a@b.c" },
      "1.1.1.1",
    );
    await deleteStand(db, s.id);
    const rows = await listFeedback(db, {});
    expect(rows).toHaveLength(1);
    expect(rows[0]!.standId).toBeNull();
    expect(rows[0]!.standName).toBeNull();
    expect(rows[0]!.contact).toBeNull();
    expect(rows[0]!.contactOk).toBe(false);
    expect(rows[0]!.message).toBe("Keep this note");
  });
});

describe("admin review helpers", () => {
  it("fails closed when the admin key is missing or short", () => {
    delete process.env.HONOR_STAND_ADMIN_KEY;
    expect(adminConfigured()).toBe(false);
    process.env.HONOR_STAND_ADMIN_KEY = "too-short";
    expect(adminConfigured()).toBe(false);
    expect(adminKeyMatches("too-short")).toBe(false);
  });

  it("matches the admin key by hash and signs a 12-hour cookie", () => {
    process.env.HONOR_STAND_ADMIN_KEY = ADMIN_KEY;
    expect(adminKeyMatches(ADMIN_KEY)).toBe(true);
    expect(adminKeyMatches("wrong-key-wrong-key-wrong-key-12")).toBe(false);
    const now = 1_800_000_000_000;
    const cookie = mintAdminCookie(now);
    expect(adminCookieValid(cookie, now)).toBe(true);
    expect(adminCookieValid(cookie, now + 12 * 60 * 60 * 1000 + 1)).toBe(false);
    process.env.HONOR_STAND_ADMIN_KEY = "rotated-admin-key-honor-stand-32ch";
    expect(adminCookieValid(cookie, now)).toBe(false);
  });

  it("updates status and notes, deletes, and guards CSV formulas", async () => {
    const db = await freshDb();
    const { stand: s } = await stand(db);
    await submitOwnerFeedback(
      db,
      s,
      { kind: "idea", message: "=1+2 <script>alert(1)</script>" },
      "1.1.1.1",
    );
    const [row] = await listFeedback(db, {});
    const updated = await updateFeedback(db, row!.id, {
      status: "planned_free",
      adminNote: "Looks useful",
    });
    expect(updated.status).toBe("planned_free");
    expect(updated.adminNote).toBe("Looks useful");
    const csv = feedbackCsv(await listFeedback(db, { status: ["planned_free"] }));
    expect(csv).toContain("'=1+2 <script>alert(1)</script>");
    expect(csv).toContain("<script>alert(1)</script>");
    await deleteFeedback(db, row!.id);
    expect(await listFeedback(db, {})).toHaveLength(0);
  });
});
