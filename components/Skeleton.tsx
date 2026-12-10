/** Grey placeholder blocks shown while a page loads. */
export function Bar({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-slate-200/70 ${className}`} />;
}

export function PanelSkeleton({ stats = 4, rows = 5 }: { stats?: number; rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading">
      <Bar className="h-7 w-48" />
      <Bar className="mt-2 h-4 w-64" />
      {stats > 0 && (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: stats }).map((_, i) => (
            <div key={i} className="card">
              <Bar className="h-3 w-24" />
              <Bar className="mt-3 h-7 w-28" />
            </div>
          ))}
        </div>
      )}
      <div className="card mt-6 space-y-3">
        <Bar className="h-5 w-40" />
        {Array.from({ length: rows }).map((_, i) => (
          <Bar key={i} className="h-10 w-full" />
        ))}
      </div>
    </div>
  );
}
