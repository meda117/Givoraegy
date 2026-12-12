export default function AdminLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="flex items-center justify-between pb-4 border-b border-[var(--border-color)]">
        <div className="space-y-2">
          <div className="h-7 w-52 rounded bg-neutral-200/80 dark:bg-neutral-800/70" />
          <div className="h-3.5 w-72 rounded bg-neutral-200/60 dark:bg-neutral-800/50" />
        </div>
        <div className="h-9 w-28 rounded bg-neutral-200/80 dark:bg-neutral-800/70" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-24 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] p-4 space-y-3"
          >
            <div className="h-3 w-20 rounded bg-neutral-200/70 dark:bg-neutral-800/60" />
            <div className="h-7 w-24 rounded bg-neutral-200/90 dark:bg-neutral-800/80" />
          </div>
        ))}
      </div>
      <div className="h-72 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)]" />
    </div>
  );
}
