import Link from "next/link";
import { requireDoctor } from "@/lib/auth";
import { db, must } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { formatINR } from "@/lib/money";
import { BookingsTable } from "@/components/bookings";
import { doctorDues, payoutHistory } from "@/lib/payouts";
import { formatInTimeZone } from "date-fns-tz";
import { PageHeader, Section, Stat } from "@/components/ui";

export default async function DoctorHome({ searchParams }: { searchParams: Promise<{ past?: string }> }) {
  const v = await requireDoctor();
  const { past } = await searchParams;
  const now = new Date().toISOString();
  const doctor = must(await db().from("doctors").select("slug, full_name").eq("id", v.doctorId).single());
  let q = db().from("bookings").select("*, doctors(full_name, timezone)").eq("doctor_id", v.doctorId).limit(200);
  q = past
    ? q.in("status", ["confirmed", "completed", "cancelled"]).lt("ends_at", now).order("starts_at", { ascending: false })
    : q.eq("status", "confirmed").gte("ends_at", now).order("starts_at");
  const rows = must(await q);
  const staff = v.role === "staff";
  const link = `${env.appUrl()}/d/${doctor.slug}`;
  // Clinic staff never see money: don't even load it for them.
  let earnedPaise = 0;
  let earnedCount = 0;
  let owed = 0;
  let payouts: Awaited<ReturnType<typeof payoutHistory>> = [];
  if (!staff) {
    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
    const earned = must(
      await db().from("bookings").select("doctor_share_paise").eq("doctor_id", v.doctorId).in("status", ["confirmed", "completed"]).gte("paid_at", monthStart),
    );
    earnedPaise = earned.reduce((a, r) => a + r.doctor_share_paise, 0);
    earnedCount = earned.length;
    const [dues, history] = await Promise.all([doctorDues(v.doctorId), payoutHistory(v.doctorId, 10)]);
    owed = dues[0] ? dues[0].duePaise + dues[0].upcomingPaise : 0;
    payouts = history;
  }

  return (
    <>
      <PageHeader title={staff ? doctor.full_name : `Hello, ${doctor.full_name}`} sub={staff ? "Clinic consultations" : undefined} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Upcoming" value={String(past ? "—" : rows.length)} />
        {!staff && <Stat label="Your earnings this month" value={formatINR(earnedPaise)} sub={`${earnedCount} consultations`} />}
        <div className="card">
          <div className="text-xs font-medium uppercase tracking-wide text-slate-500">Your booking link</div>
          <a className="link mt-1 block break-all text-sm" href={link} target="_blank" rel="noreferrer">{link}</a>
          <p className="hint">Share it with patients on WhatsApp or your clinic&apos;s Google profile.</p>
        </div>
      </div>
      {!staff && (
      <p className="mb-6 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">
        <b>See bookings in Google Calendar:</b> open the email from Google titled “… has shared a calendar with you” and click <b>Add this calendar</b>.
        All your consultations will then appear there with their Meet links. They’re always listed here too.
      </p>
      )}
      <Section title={past ? "Past consultations" : "Upcoming consultations"}>
        <div className="mb-3 flex gap-2 text-sm">
          <Link href="/doctor" className={past ? "link" : "font-semibold"}>Upcoming</Link>
          <span className="text-slate-300">|</span>
          <Link href="/doctor?past=1" className={past ? "font-semibold" : "link"}>Past</Link>
        </div>
        <BookingsTable rows={rows} base="/doctor/bookings" hideMoney={staff} />
      </Section>
      {!staff && (
      <div className="mt-6">
        <Section title="Your payouts" sub={`Not yet paid to you: ${formatINR(owed)}`}>
          {payouts.length === 0 ? (
            <p className="text-sm text-slate-500">No payouts yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="table">
                <thead><tr><th>Paid on</th><th>Consultations</th><th>Method</th><th>Reference</th><th className="text-right">Amount</th></tr></thead>
                <tbody>
                  {payouts.map((p) => (
                    <tr key={p.id}>
                      <td>{formatInTimeZone(new Date(`${p.paid_on}T12:00:00Z`), "UTC", "d MMM yyyy")}</td>
                      <td>{p.booking_count}</td>
                      <td className="uppercase">{p.method}</td>
                      <td><code className="text-xs">{p.reference || "—"}</code></td>
                      <td className="text-right font-medium tabular-nums">{formatINR(p.amount_paise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      </div>
      )}
    </>
  );
}
