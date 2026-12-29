import { redirect } from "next/navigation";
import { AdminSigninForm } from "./signin-form";
import { Footer, PublicHeader } from "@/components/chrome";
import { currentAdmin } from "@/lib/admin";

export default async function AdminSigninPage() {
  if (await currentAdmin()) redirect("/admin/feedback");
  return (
    <>
      <PublicHeader>
        <h1 className="mt-3 text-3xl font-semibold">Admin</h1>
        <p className="mt-2 text-muted-foreground">Sign in to review feedback.</p>
      </PublicHeader>
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-8">
        <AdminSigninForm />
      </main>
      <Footer />
    </>
  );
}
