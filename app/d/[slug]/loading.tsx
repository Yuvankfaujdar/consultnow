import { Bar } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div className="min-h-screen" aria-busy="true" aria-label="Loading">
      <div className="mx-auto max-w-[1120px] px-5 py-5 sm:px-6"><Bar className="h-7 w-32" /></div>
      <div className="mx-auto flex max-w-[1120px] flex-wrap gap-10 px-5 sm:px-6">
        <div className="min-w-0 flex-[999_1_460px] pt-6">
          <div className="flex items-center gap-5">
            <Bar className="h-24 w-24 rounded-[28px]" />
            <div className="flex-1 space-y-3"><Bar className="h-9 w-72 max-w-full" /><Bar className="h-5 w-48" /></div>
          </div>
          <Bar className="mt-6 h-8 w-80 max-w-full rounded-full" />
          <Bar className="mt-7 h-16 w-full max-w-[560px]" />
        </div>
        <div className="w-full flex-[1_1_380px] space-y-3 rounded-[24px] bg-white p-7 shadow-lift lg:max-w-[440px]">
          <Bar className="h-8 w-40" />
          <Bar className="h-11 w-full" />
          <Bar className="h-16 w-full" />
          <Bar className="h-28 w-full" />
          <Bar className="h-14 w-full" />
        </div>
      </div>
    </div>
  );
}
