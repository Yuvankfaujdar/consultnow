import { Bar } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-brand-50 to-slate-50" aria-busy="true" aria-label="Loading">
      <div className="mx-auto grid max-w-5xl gap-6 px-4 py-8 sm:py-12 lg:grid-cols-[1fr_1.15fr]">
        <div className="card">
          <div className="flex items-center gap-4">
            <Bar className="h-20 w-20 rounded-2xl" />
            <div className="flex-1 space-y-2">
              <Bar className="h-5 w-40" />
              <Bar className="h-4 w-28" />
            </div>
          </div>
          <Bar className="mt-6 h-16 w-full" />
        </div>
        <div className="card space-y-3">
          <Bar className="h-6 w-56" />
          <Bar className="h-16 w-full" />
          <Bar className="h-16 w-full" />
          <Bar className="h-12 w-full" />
          <Bar className="h-24 w-full" />
        </div>
      </div>
    </div>
  );
}
