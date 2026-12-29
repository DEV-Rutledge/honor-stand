import { randomBytes } from "node:crypto";
import type {
  CheckoutSessionInput,
  CheckoutSessionView,
  ConnectedAccount,
  StripeEventLike,
  StripePort,
} from "./stripe";

type MockAccount = ConnectedAccount & { customers: Set<string> };
type MockSession = CheckoutSessionView & {
  accountId: string;
  successUrl: string;
  cancelUrl: string;
  amount: number;
  saveCard: boolean;
  created: CheckoutSessionInput;
};

type Store = {
  accounts: Map<string, MockAccount>;
  sessions: Map<string, MockSession>;
  lastCheckout: CheckoutSessionInput | null;
};

const g = globalThis as unknown as { __honorStandStripeMock?: Store };

function store(): Store {
  g.__honorStandStripeMock ??= {
    accounts: new Map(),
    sessions: new Map(),
    lastCheckout: null,
  };
  return g.__honorStandStripeMock;
}

export function mockStore(): Store {
  return store();
}

export function mockCompleteOnboarding(accountId: string) {
  const a = store().accounts.get(accountId);
  if (!a) return false;
  a.chargesEnabled = true;
  a.detailsSubmitted = true;
  return true;
}

export function mockPaySession(sessionId: string): MockSession | null {
  const s = store().sessions.get(sessionId);
  if (!s || s.status !== "open") return null;
  s.status = "complete";
  s.paymentStatus = "paid";
  s.paymentIntentId = `pi_mock_${sessionId.slice(-8)}`;
  return s;
}

export function mockGetSession(sessionId: string): MockSession | undefined {
  return store().sessions.get(sessionId);
}

const id = (prefix: string) => `${prefix}_${randomBytes(8).toString("hex")}`;

export function mockStripePort(): StripePort {
  return {
    async createStandardAccount() {
      const account: MockAccount = {
        id: id("acct_mock"),
        chargesEnabled: false,
        detailsSubmitted: false,
        customers: new Set(),
      };
      store().accounts.set(account.id, account);
      return account;
    },
    async createAccountLink(accountId, refreshUrl, returnUrl) {
      const q = new URLSearchParams({ account: accountId, refresh: refreshUrl, return: returnUrl });
      return { url: `/mock-stripe/onboard?${q.toString()}` };
    },
    async retrieveAccount(accountId) {
      const a = store().accounts.get(accountId);
      if (!a) throw new Error("No such account");
      return a;
    },
    async createCustomer(accountId) {
      const a = store().accounts.get(accountId);
      if (!a) throw new Error("No such account");
      const cid = id("cus_mock");
      a.customers.add(cid);
      return { id: cid };
    },
    async createCheckoutSession(input) {
      store().lastCheckout = input;
      const amount = input.lines.reduce((s, l) => s + l.unitCents * l.qty, 0);
      const session: MockSession = {
        id: id("cs_mock"),
        url: "",
        status: "open",
        paymentStatus: "unpaid",
        amountTotal: amount,
        currency: "usd",
        paymentIntentId: null,
        customerId: input.customerId ?? null,
        accountId: input.accountId,
        successUrl: input.successUrl,
        cancelUrl: input.cancelUrl,
        amount,
        saveCard: input.saveCard,
        created: input,
      };
      session.url = `/mock-stripe/checkout?session_id=${encodeURIComponent(session.id)}`;
      store().sessions.set(session.id, session);
      return session;
    },
    async retrieveCheckoutSession(accountId, sessionId) {
      const s = store().sessions.get(sessionId);
      if (!s || s.accountId !== accountId) throw new Error("No such checkout session");
      return s;
    },
    async expireCheckoutSession(_accountId, sessionId) {
      const s = store().sessions.get(sessionId);
      if (s && s.status === "open") {
        s.status = "expired";
        s.paymentStatus = "unpaid";
      }
    },
    async createRefund(_accountId, paymentIntentId) {
      return { id: `re_mock_${paymentIntentId.slice(-8)}` };
    },
    constructEvent(): StripeEventLike {
      throw new Error("Mock webhook events are verified with the real HMAC helper");
    },
  };
}
