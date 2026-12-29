import Link from "next/link";
import { formatInTimeZone } from "date-fns-tz";
import { requireDoctor } from "@/lib/auth";
import { db, must } from "@/lib/supabase/admin";
import { formatINR } from "@/lib/money";
import { Empty, PageHeader, Segmented } from "@/components/ui";
import type { Booking } from "@/lib/types";

type Row = Pick<
  Booking,
  "id" | "starts_at" | "minutes" | "patient_name" | "patient_phone" | "type_name" | "status" | "refund_status" | "doctor_share_paise" | "doctor_notes" | "prescription"
> & { prescriptions?: { status: string }[] };

const RANGES = { week: "This week", month: "This month", all: "All" } as const;

function statusOf(r: Row) {
  if (r.status === "cancelled") return { label: r.refund_status !== "none" ? "Cancelled · refunded" : "Cancelled", dot: "bg-red-600" };
  if (r.status === "completed") return { label: "Completed", dot: "bg-[#2563EB]" };
  return { label: "Done", dot: "bg-slate-400" };
}

export default async function DoctorPast({ searchParams }: { searchParams: Promise<{ range?: string; q?: string }> }) {
  const v = await requireDoctor();
  const staff = v.role === "staff";
  const sp = await searchParams;
  const range = (sp.range && sp.range in RANGES ? sp.range : "week") as keyof typeof RANGES;
  const term = (sp.q ?? "").trim().slice(0, 60);
  const doctor = must(await db().from("doctors").select("timezone").eq("id", v.doctorId).single());
  const tz = doctor.timezone as string;

  const now = new Date();
  let q = db()
    .from("bookings")
    .select("id, starts_at, minutes, patient_name, patient_phone, type_name, status, refund_status, doctor_share_paise, doctor_notes, prescription, prescriptions(status)")
    .eq("doctor_id", v.doctorId)
    .in("status", ["confirmed", "completed", "cancelled"])
    .lt("starts_at", now.toISOString())
    .order("starts_at", { ascending: false })
    .limit(200);
  if (range !== "all") {
    const from = new Date(now.getTime() - (range === "week" ? 7 : 31) * 86400_000);
    q = q.gte("starts_at", from.toISOString());
  }
  if (term) {
    const safe = term.replace(/[%,()]/g, " ");
    q = q.or(`patient_name.ilike.%${safe}%,patient_phone.ilike.%${safe}%`);
  }
  const rows = must(await q) as Row[];
  const href = (r: string) => `/doctor/past?range=${r}${term ? `&q=${encodeURIComponent(term)}` : ""}`;

  return (
    <>
      <PageHeader title="Past consultations" sub={staff ? "Consultations that have already happened." : "Your notes and prescriptions stay with each consultation."} />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Segmented items={(Object.keys(RANGES) as (keyof typeof RANGES)[]).map((k) => ({ href: href(k), label: RANGES[k], on: k === range }))} />
        <form className="flex min-w-[260px] flex-1 sm:max-w-sm" action="/doctor/past">
          <input type="hidden" name="range" value={range} />
          <label className="sr-only" htmlFor="q">Search patients</label>
          <input id="q" name="q" defaultValue={term} className="input" placeholder="Search by patient name or phone" />
        </form>
      </div>

      {rows.length === 0 ? (
        <Empty>{term ? "No consultations match that search." : "No past consultations in this period."}</Empty>
      ) : (
        <>
          {/* Laptop: table */}
          <div className="hidden overflow-x-auto rounded-card bg-white px-6 py-2 md:block">
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Patient</th>
                  <th>Consultation</th>
                  <th>Status</th>
                  {!staff && <th>Notes</th>}
                  {!staff && <th className="text-right">You earn</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const s = statusOf(r);
                  const hasNotes = Boolean(r.doctor_notes || r.prescription);
                  const rxSent = r.prescriptions?.some((x) => x.status === "sent");
                  return (
                    <tr key={r.id}>
                      <td className="whitespace-nowrap">
                        <div className="font-semibold">{formatInTimeZone(new Date(r.starts_at), tz, "EEE d MMM")}</div>
                        <div className="text-xs text-slate-500">{formatInTimeZone(new Date(r.starts_at), tz, "h:mm a")}</div>
                      </td>
                      <td>
                        <Link href={`/doctor/bookings/${r.id}`} className="font-medium text-ink hover:text-brand-600">{r.patient_name}</Link>
                        <div className="text-xs text-slate-500">{r.patient_phone}</div>
                      </td>
                      <td>{r.type_name} · {r.minutes} min</td>
                      <td>
                        <span className="inline-flex items-center gap-1.5 text-[13px] font-medium">
                          <span className={`h-2 w-2 rounded-full ${s.dot}`} />
                          {s.label}
                        </span>
                      </td>
                      {!staff && (
                        <td>
                          {r.status === "cancelled" ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            <Link href={`/doctor/bookings/${r.id}`} className={`text-[13px] font-semibold ${hasNotes || rxSent ? "text-brand-600" : "text-[#9A3412]"}`}>
                              {rxSent ? "Prescription sent" : hasNotes ? "Notes" : "Add notes"}
                            </Link>
                          )}
                        </td>
                      )}
                      {!staff && (
                        <td className={`text-right font-semibold tabular-nums ${r.status === "cancelled" ? "text-slate-500" : ""}`}>
                          {formatINR(r.status === "cancelled" && r.refund_status !== "none" ? 0 : r.doctor_share_paise)}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Phone: list grouped by day */}
          <div className="space-y-4 md:hidden">
            {groupByDay(rows, tz).map(([day, list]) => (
              <div key={day}>
                <div className="mb-2 text-[13px] font-semibold text-slate-500">{day}</div>
                <section className="rounded-card bg-white px-4">
                  {list.map((r, i) => (
                    <Link key={r.id} href={`/doctor/bookings/${r.id}`} className={`flex items-center gap-3 py-3.5 ${i < list.length - 1 ? "border-b border-line" : ""}`}>
                      <div className="min-w-0 flex-1">
                        <div className={`truncate font-semibold ${r.status === "cancelled" ? "text-slate-500" : ""}`}>{r.patient_name}</div>
                        <div className="truncate text-[13px] text-slate-500">
                          {formatInTimeZone(new Date(r.starts_at), tz, "h:mm a")} · {r.type_name} · {statusOf(r).label}
                        </div>
                      </div>
                      {!staff && <div className="text-sm font-semibold tabular-nums">{formatINR(r.status === "cancelled" && r.refund_status !== "none" ? 0 : r.doctor_share_paise)}</div>}
                    </Link>
                  ))}
                </section>
              </div>
            ))}
          </div>
          {rows.length === 200 && <p className="mt-3 text-[13px] text-slate-500">Showing the latest 200. Search to find older ones.</p>}
        </>
      )}
    </>
  );
}

function groupByDay(rows: Row[], tz: string) {
  const out: [string, Row[]][] = [];
  for (const r of rows) {
    const d = formatInTimeZone(new Date(r.starts_at), tz, "EEEE, d MMM");
    const last = out[out.length - 1];
    if (last && last[0] === d) last[1].push(r);
    else out.push([d, [r]]);
  }
  return out;
}
