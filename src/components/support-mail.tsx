import { SUPPORT_EMAIL, supportMailto } from "@/lib/support";

export function SupportMail({ className }: { className?: string }) {
  return (
    <a className={className ?? "underline underline-offset-4"} href={supportMailto()}>
      {SUPPORT_EMAIL}
    </a>
  );
}

/** Kit wording: stuck farmers email Ryan or use the owner-app feedback button. */
export function FarmerHelpNote({ className }: { className?: string }) {
  return (
    <p className={className}>
      Stuck? Email Ryan at <SupportMail /> for setup help, or tap the feedback button in the owner
      app to send a note.
    </p>
  );
}
