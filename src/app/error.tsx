"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-5 py-10">
      <h1 className="text-2xl font-semibold">Something went wrong on our side. Try again.</h1>
      <button
        type="button"
        className="inline-flex h-12 w-fit items-center rounded-lg bg-primary px-5 font-medium text-primary-foreground"
        onClick={() => reset()}
      >
        Try again
      </button>
    </main>
  );
}
