/**
 * Preorders ship behind two switches, both off by default:
 * - PREORDERS_ENABLED: deployment kill-switch. Unset or 0 hides every preorder route and tab.
 * - stands.preorders_enabled: per-stand unlock, set by hand until billing exists.
 *
 * No billing, subscription, or price lives here.
 */
export function preordersGloballyEnabled(): boolean {
  const v = process.env.PREORDERS_ENABLED;
  if (v === undefined || v === "") return false;
  return v === "1" || v.toLowerCase() === "true" || v.toLowerCase() === "yes";
}

export function preordersOwnerTabVisible(): boolean {
  return preordersGloballyEnabled();
}

export function preordersLiveForStand(stand: {
  preordersEnabled: boolean;
  isDemo: boolean;
}): boolean {
  return preordersGloballyEnabled() && stand.preordersEnabled && !stand.isDemo;
}

export const PREORDERS_COMING_SOON =
  "Preorders are coming soon for this stand. Buyers will not see them until this stand is turned on.";

export const COMPLIANCE_ACK_VERSION = "v1";
export const COMPLIANCE_ACK_TEXT =
  "I'm responsible for meeting the processing, inspection, licensing and labeling rules that apply to this item.";

export const HOLD_GRACE_MS = 2 * 60 * 1000;
