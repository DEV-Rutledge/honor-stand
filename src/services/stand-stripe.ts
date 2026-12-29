import type { Db } from "@/db";
import { PAY_DEFAULTS } from "@/lib/pay-defaults";
import {
  getStripe,
  isOwnerStripeSetupError,
  stripeConfigured,
  StripeNotConfigured,
} from "@/lib/stripe";
import { allow, refund } from "./rate-limit";
import { RateLimited } from "./stands";

export type StandStripe = {
  standId: string;
  accountId: string;
  chargesEnabled: boolean;
  detailsSubmitted: boolean;
  cardOffered: boolean;
  disconnectedAt: Date | null;
};

export type StripeStatus = {
  configured: boolean;
  connected: boolean;
  chargesEnabled: boolean;
  detailsSubmitted: boolean;
  cardOffered: boolean;
  cardReady: boolean;
};

type Row = {
  stand_id: string;
  account_id: string;
  charges_enabled: boolean;
  details_submitted: boolean;
  card_offered: boolean;
  disconnected_at: Date | string | null;
};

const COLS =
  "stand_id, account_id, charges_enabled, details_submitted, card_offered, disconnected_at";

function toRow(r: Row): StandStripe {
  return {
    standId: r.stand_id,
    accountId: r.account_id,
    chargesEnabled: r.charges_enabled,
    detailsSubmitted: r.details_submitted,
    cardOffered: r.card_offered,
    disconnectedAt: r.disconnected_at ? new Date(r.disconnected_at) : null,
  };
}

export async function getStandStripe(db: Db, standId: string): Promise<StandStripe | null> {
  const rows = await db.query<Row>(`select ${COLS} from stand_stripe where stand_id = $1`, [
    standId,
  ]);
  return rows[0] ? toRow(rows[0]) : null;
}

export async function standStripeByAccount(db: Db, accountId: string): Promise<StandStripe | null> {
  const rows = await db.query<Row>(`select ${COLS} from stand_stripe where account_id = $1`, [
    accountId,
  ]);
  return rows[0] ? toRow(rows[0]) : null;
}

export function cardReady(row: StandStripe | null): boolean {
  if (!stripeConfigured() || !row) return false;
  if (row.disconnectedAt) return false;
  if (!row.chargesEnabled) return false;
  if (PAY_DEFAULTS.cardToggleEnabled && !row.cardOffered) return false;
  return true;
}

export async function stripeStatus(db: Db, standId: string): Promise<StripeStatus> {
  const row = await getStandStripe(db, standId);
  const connected = !!row && !row.disconnectedAt;
  return {
    configured: stripeConfigured(),
    connected,
    chargesEnabled: connected && !!row?.chargesEnabled,
    detailsSubmitted: connected && !!row?.detailsSubmitted,
    cardOffered: connected && !!row?.cardOffered,
    cardReady: cardReady(row),
  };
}

async function saveAccount(
  db: Db,
  standId: string,
  account: { id: string; chargesEnabled: boolean; detailsSubmitted: boolean },
) {
  await db.query(
    `insert into stand_stripe (stand_id, account_id, charges_enabled, details_submitted, disconnected_at, updated_at)
     values ($1, $2, $3, $4, null, now())
     on conflict (stand_id) do update set
       account_id = excluded.account_id,
       charges_enabled = excluded.charges_enabled,
       details_submitted = excluded.details_submitted,
       disconnected_at = null,
       updated_at = now()`,
    [standId, account.id, account.chargesEnabled, account.detailsSubmitted],
  );
}

/** Create or reuse this stand's Standard account and return a fresh onboarding link. */
export async function startOnboarding(
  db: Db,
  standId: string,
  origin: string,
  returnPath = "/manage/payments?stripe=return",
): Promise<{ url: string }> {
  if (!stripeConfigured()) throw new StripeNotConfigured();
  const bucket = `stripe-onboard:${standId}`;
  if (!(await allow(db, bucket, 10, 3600))) {
    throw new RateLimited("Too many Stripe setup links. Try again in an hour.");
  }
  try {
    const stripe = await getStripe();
    let row = await getStandStripe(db, standId);
    if (!row) {
      const created = await stripe.createStandardAccount();
      await saveAccount(db, standId, created);
      row = (await getStandStripe(db, standId))!;
    } else if (row.disconnectedAt) {
      await db.query(
        "update stand_stripe set disconnected_at = null, updated_at = now() where stand_id = $1",
        [standId],
      );
    }
    const link = await stripe.createAccountLink(
      row.accountId,
      `${origin}/api/manage/stripe/refresh`,
      `${origin}${returnPath}`,
    );
    return { url: link.url };
  } catch (e) {
    await refund(db, bucket);
    throw e;
  }
}

/** Pull charges_enabled / details_submitted from Stripe after the owner returns. */
export async function refreshAccountStatus(db: Db, standId: string): Promise<StripeStatus> {
  const row = await getStandStripe(db, standId);
  if (!row || row.disconnectedAt || !stripeConfigured()) return stripeStatus(db, standId);
  try {
    const stripe = await getStripe();
    const account = await stripe.retrieveAccount(row.accountId);
    await db.query(
      `update stand_stripe set charges_enabled = $2, details_submitted = $3, updated_at = now()
       where stand_id = $1`,
      [standId, account.chargesEnabled, account.detailsSubmitted],
    );
  } catch (e) {
    if (isOwnerStripeSetupError(e)) throw e;
    // Keep the last known status if Stripe is unreachable.
  }
  return stripeStatus(db, standId);
}

export async function applyAccountUpdated(
  db: Db,
  accountId: string,
  chargesEnabled: boolean,
  detailsSubmitted: boolean,
) {
  await db.query(
    `update stand_stripe set charges_enabled = $2, details_submitted = $3, updated_at = now()
     where account_id = $1`,
    [accountId, chargesEnabled, detailsSubmitted],
  );
}

export async function markDeauthorized(db: Db, accountId: string) {
  await db.query(
    "update stand_stripe set disconnected_at = now(), charges_enabled = false, updated_at = now() where account_id = $1",
    [accountId],
  );
}

/** Stops offering card. Does not delete anything in Stripe. */
export async function disconnectStripe(db: Db, standId: string): Promise<void> {
  await db.query(
    "update stand_stripe set disconnected_at = now(), updated_at = now() where stand_id = $1",
    [standId],
  );
}

export async function setCardOffered(db: Db, standId: string, offered: boolean): Promise<void> {
  if (!PAY_DEFAULTS.cardToggleEnabled) return;
  await db.query(
    "update stand_stripe set card_offered = $2, updated_at = now() where stand_id = $1 and disconnected_at is null",
    [standId, offered],
  );
}
