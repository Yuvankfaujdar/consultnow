import { Bar } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div className="min-h-screen bg-slate-50 px-4 py-10" aria-busy="true" aria-label="Loading">
      <div className="mx-auto max-w-lg space-y-4">
        <Bar className="h-20 w-full rounded-2xl" />
        <div className="card space-y-3">
          <Bar className="h-5 w-40" />
          <Bar className="h-16 w-full" />
          <Bar className="h-12 w-full" />
        </div>
      </div>
    </div>
  );
}
