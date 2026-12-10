import { formatInTimeZone } from "date-fns-tz";
import { ActionForm, Submit } from "@/components/ActionForm";
import { TypeForm } from "@/components/TypeForm";
import { Badge, Empty, Section } from "@/components/ui";
import { addTimeOff, deleteTimeOff, saveAvailability } from "@/app/actions";
import { db, must } from "@/lib/supabase/admin";
import { describePrice, type ConsultationType } from "@/lib/pricing";
import { formatINR } from "@/lib/money";
import { WEEKDAYS, type Doctor } from "@/lib/types";

/** Pricing, weekly hours and time off for one doctor. Used by admin and (when allowed) the doctor. */
export async function DoctorScheduleManager({ doctor }: { doctor: Doctor }) {
  const [types, rules, timeOff] = await Promise.all([
    db().from("consultation_types").select("*").eq("doctor_id", doctor.id).order("sort_order").order("created_at"),
    db().from("availability_rules").select("*").eq("doctor_id", doctor.id).order("weekday").order("start_time"),
    db()
      .from("time_off")
      .select("*")
      .eq("doctor_id", doctor.id)
      .gt("ends_at", new Date().toISOString())
      .order("starts_at"),
  ]);

  const byDay = WEEKDAYS.map((_, wd) =>
    must(rules)
      .filter((r) => r.weekday === wd)
      .map((r) => `${String(r.start_time).slice(0, 5)}-${String(r.end_time).slice(0, 5)}`)
      .join(", "),
  );
  const tz = doctor.timezone;

  return (
    <div className="space-y-6">
      <Section id="pricing" title="Consultations & pricing" sub="Offer a fixed price per slot, a per-minute price, or both.">
        <div className="space-y-3">
          {(must(types) as ConsultationType[]).map((t) => (
            <details key={t.id} className="group rounded-2xl bg-slate-50">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5">
                <div>
                  <span className="font-medium">{t.name}</span>{" "}
                  <span className="text-sm text-slate-500">· {describePrice(t, formatINR)}</span>
                </div>
                <div className="flex items-center gap-2">
                  {t.is_active ? <Badge color="green">Bookable</Badge> : <Badge>Hidden</Badge>}
                  <span className="text-[13px] font-semibold text-brand-600 group-open:hidden">Edit</span>
                </div>
              </summary>
              <div className="border-t border-slate-200 p-4">
                <TypeForm doctorId={doctor.id} type={t} />
              </div>
            </details>
          ))}
          {must(types).length === 0 && <Empty>No consultation types yet. Add one below so patients can book.</Empty>}
          <details className="rounded-2xl border border-dashed border-slate-300">
            <summary className="cursor-pointer list-none px-4 py-3.5 text-sm font-semibold text-brand-600">+ Add consultation type</summary>
            <div className="border-t border-slate-200 p-4">
              <TypeForm doctorId={doctor.id} />
            </div>
          </details>
        </div>
      </Section>

      <Section
        id="hours"
        title="Weekly hours"
        sub={`Times are in ${tz}. Separate several ranges with commas, e.g. 09:00-13:00, 17:00-20:00. Leave empty for a day off.`}
      >
        <ActionForm action={saveAvailability} className="space-y-3">
          <input type="hidden" name="doctor_id" value={doctor.id} />
          {WEEKDAYS.map((d, wd) => (
            <div key={d} className="grid items-center gap-2 sm:grid-cols-[120px_1fr]">
              <label className="text-sm font-medium text-slate-700" htmlFor={`day_${wd}`}>{d}</label>
              <input id={`day_${wd}`} name={`day_${wd}`} className="input" defaultValue={byDay[wd]} placeholder="Not available" />
            </div>
          ))}
          <div className="pt-1">
            <Submit>Save weekly hours</Submit>
          </div>
        </ActionForm>
      </Section>

      <Section id="timeoff" title="Time off" sub="Block dates or hours when the doctor is unavailable (leave, conferences).">
        <div className="space-y-2">
          {must(timeOff).map((t) => (
            <div key={t.id} className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-3 text-sm">
              <div>
                {formatInTimeZone(new Date(t.starts_at), tz, "d MMM yyyy, HH:mm")} →{" "}
                {formatInTimeZone(new Date(t.ends_at), tz, "d MMM yyyy, HH:mm")}
                {t.reason && <span className="text-slate-500"> · {t.reason}</span>}
              </div>
              <ActionForm action={deleteTimeOff}>
                <input type="hidden" name="doctor_id" value={doctor.id} />
                <input type="hidden" name="id" value={t.id} />
                <Submit className="btn-secondary btn-sm" pendingText="…">Remove</Submit>
              </ActionForm>
            </div>
          ))}
        </div>
        <ActionForm action={addTimeOff} className="mt-4 grid gap-3 sm:grid-cols-6">
          <input type="hidden" name="doctor_id" value={doctor.id} />
          <div className="sm:col-span-2">
            <label className="label">From</label>
            <div className="flex gap-2">
              <input type="date" name="from_date" className="input" required />
              <input type="time" name="from_time" className="input w-32" />
            </div>
          </div>
          <div className="sm:col-span-2">
            <label className="label">To</label>
            <div className="flex gap-2">
              <input type="date" name="to_date" className="input" />
              <input type="time" name="to_time" className="input w-32" />
            </div>
            <p className="hint">Leave times empty to block whole days.</p>
          </div>
          <div>
            <label className="label">Reason</label>
            <input name="reason" className="input" placeholder="Leave" />
          </div>
          <div className="flex items-end">
            <Submit>Add</Submit>
          </div>
        </ActionForm>
      </Section>
    </div>
  );
}
