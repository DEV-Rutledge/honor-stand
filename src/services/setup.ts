import type { Db } from "@/db";
import {
  deriveSetupProgress,
  hasPaymentHandle,
  parseSetup,
  type SetupProgress,
  type SetupRecord,
  type SetupStepId,
} from "@/lib/setup";
import { brandingSaved } from "@/lib/branding";
import { listProducts } from "./products";
import { stripeStatus } from "./stand-stripe";
import type { Stand } from "./stands";

export async function setupProgress(db: Db, stand: Stand): Promise<SetupProgress> {
  const [products, stripe] = await Promise.all([
    listProducts(db, stand.id, true),
    stripeStatus(db, stand.id),
  ]);
  return deriveSetupProgress(stand.setup, {
    productCount: products.filter((p) => p.active).length,
    chargesEnabled: stripe.chargesEnabled,
    hasPaymentHandle: hasPaymentHandle(stand.payments),
    brandingSaved: brandingSaved(stand.branding),
  });
}

async function saveSetup(db: Db, standId: string, setup: SetupRecord) {
  await db.query("update stands set setup = $2 where id = $1 and is_demo = false", [
    standId,
    JSON.stringify(setup),
  ]);
}

export async function markSetupStarted(db: Db, stand: Stand): Promise<SetupRecord> {
  const setup = parseSetup(stand.setup);
  if (!setup.startedAt) {
    setup.startedAt = new Date().toISOString();
    await saveSetup(db, stand.id, setup);
  }
  return setup;
}

export async function skipSetupStep(db: Db, stand: Stand, step: SetupStepId): Promise<SetupRecord> {
  const setup = parseSetup(stand.setup);
  if (!setup.skipped.includes(step)) setup.skipped = [...setup.skipped, step];
  if (!setup.startedAt) setup.startedAt = new Date().toISOString();
  await saveSetup(db, stand.id, setup);
  return setup;
}

export async function markPrinted(db: Db, stand: Stand): Promise<SetupRecord> {
  const setup = parseSetup(stand.setup);
  setup.printedAt = setup.printedAt ?? new Date().toISOString();
  await saveSetup(db, stand.id, setup);
  return setup;
}

export async function markCashOnly(db: Db, stand: Stand): Promise<SetupRecord> {
  const setup = parseSetup(stand.setup);
  setup.cashOnlyAt = setup.cashOnlyAt ?? new Date().toISOString();
  await saveSetup(db, stand.id, setup);
  return setup;
}

export async function finishSetup(db: Db, stand: Stand): Promise<SetupRecord> {
  const setup = parseSetup(stand.setup);
  setup.finishedAt = setup.finishedAt ?? new Date().toISOString();
  await saveSetup(db, stand.id, setup);
  return setup;
}

export async function dismissSetupChecklist(db: Db, stand: Stand): Promise<SetupRecord> {
  const setup = parseSetup(stand.setup);
  setup.dismissedAt = setup.dismissedAt ?? new Date().toISOString();
  await saveSetup(db, stand.id, setup);
  return setup;
}
