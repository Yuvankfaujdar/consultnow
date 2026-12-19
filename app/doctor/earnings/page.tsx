import { formatInTimeZone } from "date-fns-tz";
import { requireDoctorOwner } from "@/lib/auth";
import { db, must } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { formatINR } from "@/lib/money";
import { doctorDues, payoutHistory } from "@/lib/payouts";
import { Empty, PageHeader, Stat } from "@/components/ui";

export default async function DoctorEarnings() {
  const v = await requireDoctorOwner();
  const doctor = must(await db().from("doctors").select("commission_bps, payout_upi_id, bank_account_number, timezone").eq("id", v.doctorId).single());
  const tz = doctor.timezone as string;
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
  const [month, dues, payouts, paidAll] = await Promise.all([
    db().from("bookings").select("doctor_share_paise").eq("doctor_id", v.doctorId).in("status", ["confirmed", "completed"]).gte("paid_at", monthStart),
    doctorDues(v.doctorId),
    payoutHistory(v.doctorId, 30),
    db().from("doctor_payouts").select("amount_paise").eq("doctor_id", v.doctorId),
  ]);
  const m = must(month);
  const earned = m.reduce((a, r) => a + r.doctor_share_paise, 0);
  const d = dues[0];
  const readyNow = d?.duePaise ?? 0;
  const waiting = d?.upcomingPaise ?? 0;
  const paidTotal = must(paidAll).reduce((a, r) => a + r.amount_paise, 0);
  const pct = 100 - doctor.commission_bps / 100;
  const to = doctor.payout_upi_id ? `UPI ${doctor.payout_upi_id}` : doctor.bank_account_number ? `bank account ending ${String(doctor.bank_account_number).slice(-4)}` : "your account (add UPI or bank details with the admin)";
  const holdH = env.payoutHoldHours();

  return (
    <>
      <PageHeader title="Earnings" sub="Patients pay Book My Consult. Your share is sent to you after each consultation." />
      <div className="grid gap-4 md:grid-cols-3">
        <Stat dark label="Ready to be paid to you" value={formatINR(readyNow)} sub={`${d?.due.length ?? 0} consultations · to ${to}`} />
        <Stat label={`${formatInTimeZone(new Date(), tz, "MMMM")} so far`} value={formatINR(earned)} sub={`${m.length} consultations`} />
        <Stat label="Already paid to you" value={formatINR(paidTotal)} sub={payouts[0] ? `Last on ${formatInTimeZone(new Date(`${payouts[0].paid_on}T12:00:00Z`), "UTC", "d MMM")}` : "No payouts yet"} />
      </div>
      {waiting > 0 && (
        <p className="mt-3 text-[13px] text-slate-500">
          {formatINR(waiting)} more becomes payable {holdH} hours after each consultation ends (time to handle any refund request).
        </p>
      )}

      <section className="mt-5 rounded-card bg-white px-6 py-5">
        <h2 className="mb-2 text-lg font-semibold">Payouts</h2>
        {payouts.length === 0 ? (
          <Empty>No payouts yet.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="table min-w-[560px]">
              <thead>
                <tr><th>Paid on</th><th>Consultations</th><th>Method</th><th>Reference</th><th className="text-right">Amount</th></tr>
              </thead>
              <tbody>
                {payouts.map((p) => (
                  <tr key={p.id}>
                    <td className="font-semibold">{formatInTimeZone(new Date(`${p.paid_on}T12:00:00Z`), "UTC", "EEE d MMM yyyy")}</td>
                    <td>{p.booking_count}</td>
                    <td className="uppercase text-slate-600">{p.method}</td>
                    <td className="text-[13px] text-slate-500">{p.reference || "—"}</td>
                    <td className="text-right font-semibold tabular-nums">{formatINR(p.amount_paise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="mt-5 rounded-card bg-white p-6">
        <h2 className="mb-3 text-base font-semibold">How each payment splits</h2>
        <div className="mb-3 flex h-2.5 overflow-hidden rounded-full">
          <span className="bg-brand-600" style={{ width: `${pct}%` }} />
          <span className="flex-1 bg-slate-300" />
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <span><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-brand-600" />You get <b>{pct}%</b></span>
          <span className="text-slate-500"><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-slate-300" />Platform fee {100 - pct}%</span>
          <span className="text-slate-500">Refunded consultations are not counted.</span>
        </div>
      </section>
    </>
  );
}
