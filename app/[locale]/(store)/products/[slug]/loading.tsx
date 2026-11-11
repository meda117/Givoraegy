export default function ProductDetailLoading() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-12 animate-pulse">
      {/* Breadcrumb Skeleton */}
      <div className="flex items-center gap-2 mb-8">
        <div className="h-4 w-16 bg-neutral-200 dark:bg-neutral-800 rounded" />
        <span className="text-neutral-400">/</span>
        <div className="h-4 w-24 bg-neutral-200 dark:bg-neutral-800 rounded" />
        <span className="text-neutral-400">/</span>
        <div className="h-4 w-32 bg-neutral-200 dark:bg-neutral-800 rounded" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-14">
        {/* Gallery Skeleton */}
        <div className="space-y-4">
          <div className="aspect-square w-full rounded-sm bg-neutral-200 dark:bg-neutral-800" />
          <div className="grid grid-cols-4 gap-3">
            <div className="aspect-square rounded-sm bg-neutral-200 dark:bg-neutral-800" />
            <div className="aspect-square rounded-sm bg-neutral-200 dark:bg-neutral-800" />
            <div className="aspect-square rounded-sm bg-neutral-200 dark:bg-neutral-800" />
            <div className="aspect-square rounded-sm bg-neutral-200 dark:bg-neutral-800" />
          </div>
        </div>

        {/* Info Skeleton */}
        <div className="space-y-6">
          <div className="space-y-3">
            <div className="h-8 w-3/4 bg-neutral-200 dark:bg-neutral-800 rounded" />
            <div className="h-5 w-1/4 bg-neutral-200 dark:bg-neutral-800 rounded" />
          </div>

          <div className="space-y-2 pt-4 border-t border-neutral-100 dark:border-neutral-800">
            <div className="h-4 w-full bg-neutral-200 dark:bg-neutral-800 rounded" />
            <div className="h-4 w-5/6 bg-neutral-200 dark:bg-neutral-800 rounded" />
            <div className="h-4 w-2/3 bg-neutral-200 dark:bg-neutral-800 rounded" />
          </div>

          <div className="p-4 rounded-sm border border-neutral-200 dark:border-neutral-800 space-y-3">
            <div className="h-5 w-1/3 bg-neutral-200 dark:bg-neutral-800 rounded" />
            <div className="h-10 w-full bg-neutral-200 dark:bg-neutral-800 rounded" />
          </div>

          <div className="flex gap-4 pt-4">
            <div className="h-12 flex-1 bg-neutral-900/10 dark:bg-white/10 rounded-sm" />
            <div className="h-12 w-12 bg-neutral-200 dark:bg-neutral-800 rounded-sm" />
          </div>
        </div>
      </div>
    </div>
  );
}
