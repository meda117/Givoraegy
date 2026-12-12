export default function StoreLoading() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8 animate-pulse">
      <div className="h-44 sm:h-64 rounded-2xl bg-neutral-200/80 dark:bg-neutral-800/70" />
      <div className="space-y-3 max-w-md">
        <div className="h-6 w-48 rounded bg-neutral-200/80 dark:bg-neutral-800/70" />
        <div className="h-4 w-72 rounded bg-neutral-200/60 dark:bg-neutral-800/50" />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-5">
        {Array.from({ length: 8 }).map((_, i) => (
          <div
            key={i}
            className="rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] p-2.5 sm:p-3.5 space-y-3"
          >
            <div className="aspect-square rounded-lg bg-neutral-200/80 dark:bg-neutral-800/70" />
            <div className="h-4 w-3/4 rounded bg-neutral-200/80 dark:bg-neutral-800/70" />
            <div className="h-3 w-1/2 rounded bg-neutral-200/60 dark:bg-neutral-800/50" />
            <div className="flex items-center justify-between pt-2">
              <div className="h-5 w-16 rounded bg-neutral-200/80 dark:bg-neutral-800/70" />
              <div className="h-7 w-14 rounded-lg bg-neutral-200/80 dark:bg-neutral-800/70" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
