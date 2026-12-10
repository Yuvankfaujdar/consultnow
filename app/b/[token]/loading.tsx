import { Bar } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div className="min-h-screen px-5 py-12" aria-busy="true" aria-label="Loading">
      <div className="mx-auto max-w-md space-y-5">
        <Bar className="mx-auto h-16 w-16 rounded-full" />
        <Bar className="mx-auto h-8 w-48" />
        <div className="card space-y-3"><Bar className="h-12 w-full" /><Bar className="h-20 w-full" /></div>
        <Bar className="h-14 w-full rounded-[14px]" />
      </div>
    </div>
  );
}
