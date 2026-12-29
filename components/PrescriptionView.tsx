import { DAY_NAMES, followUpText, howLong, howToUse, itemTitle, patientWarnings, TIME_LABEL, TIMES, type RxContent } from "@/lib/prescription";

/** The medicines and advice exactly as the patient reads them. */
export function PrescriptionView({ content: c, start }: { content: RxContent; start: string }) {
  return (
    <div className="flex flex-col gap-4">
      {c.items.map((i, n) => {
        const warnings = patientWarnings(i);
        // A once-a-week medicine shows its day, so the strip never looks like a daily dose.
        const mark = i.frequency === "weekly" ? DAY_NAMES[i.weekday ?? 0].slice(0, 3) : /^\d+ \w{2,8}$/.test(i.amount) ? i.amount : "Yes";
        return (
          <section key={n} className="flex flex-col gap-3.5 rounded-card bg-white p-5">
            <h2 className="break-words text-[19px] font-semibold leading-snug">{n + 1}. {itemTitle(i)}</h2>
            <p className="break-words text-lg font-medium leading-normal">{howToUse(i)}</p>
            {i.times.length > 0 && (
              <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                {TIMES.map((t) => {
                  const on = i.times.includes(t);
                  return (
                    <div key={t} className={`rounded-xl px-0.5 py-2.5 text-center text-[13px] leading-snug ${on ? "bg-brand-600 font-semibold text-white" : "bg-slate-100 font-medium text-slate-600"}`}>
                      <div>{TIME_LABEL[t]}</div>
                      <div>{on ? mark : "–"}</div>
                    </div>
                  );
                })}
              </div>
            )}
            <p className="break-words text-[15px] leading-normal"><strong>{howLong(i, start)}</strong> {i.extra}</p>
            {warnings.length > 0 && (
              <ul className="space-y-1 rounded-2xl bg-[#FFF7ED] px-3.5 py-3 text-[15px] leading-normal text-[#7C2D12]">
                {warnings.map((w) => <li key={w}>{w}</li>)}
              </ul>
            )}
          </section>
        );
      })}
      {(c.advice || c.followUpDays) && (
        <section className="flex flex-col gap-2 rounded-card bg-white p-5 text-[15px] leading-relaxed">
          <h2 className="text-[17px] font-semibold">Advice from your doctor</h2>
          {c.advice && <p className="whitespace-pre-wrap break-words">{c.advice}</p>}
          {c.followUpDays && <p className="font-semibold">{followUpText(c.followUpDays, start)}</p>}
        </section>
      )}
    </div>
  );
}
