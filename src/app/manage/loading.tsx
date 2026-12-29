export default function ManageLoading() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-6">
      <p role="status" className="text-lg">
        One moment…
      </p>
      <div className="mt-4 h-24 animate-pulse rounded-lg bg-muted" />
      <div className="mt-3 h-24 animate-pulse rounded-lg bg-muted" />
    </main>
  );
}
