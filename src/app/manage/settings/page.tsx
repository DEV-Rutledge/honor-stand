import type { Metadata } from "next";
import { OwnerShell, card } from "@/components/chrome";
import { MascotVisibility } from "@/components/client/mascot-visibility";
import { DeleteStand, KeyAndSession, StandForm } from "@/components/client/settings-forms";
import { FarmerHelpNote } from "@/components/support-mail";
import { preordersOwnerTabVisible } from "@/lib/preorder-flag";
import { requireStand } from "@/lib/server";

export const metadata: Metadata = { title: "Settings · Honor Stand", robots: { index: false } };

export default async function SettingsPage() {
  const stand = await requireStand();
  return (
    <OwnerShell
      standName={stand.name}
      slug={stand.slug}
      active="/manage/settings"
      showPreorders={preordersOwnerTabVisible()}
    >
      <h1 className="mb-4 text-2xl font-semibold">Settings</h1>
      <div className="flex flex-col gap-4">
        <StandForm name={stand.name} timeZone={stand.timeZone} />
        <section className={`${card} flex flex-col gap-3`} aria-labelledby="help-support">
          <h2 id="help-support" className="text-lg font-semibold">
            Help & support
          </h2>
          <FarmerHelpNote />
        </section>
        <MascotVisibility />
        <KeyAndSession standName={stand.name} />
        <DeleteStand name={stand.name} />
      </div>
    </OwnerShell>
  );
}
