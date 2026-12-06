import { formatInTimeZone } from "date-fns-tz";
import { doctorDues, maskAccount, payoutHistory } from "@/lib/payouts";
import { env } from "@/lib/env";
import { formatINR } from "@/lib/money";
import { ActionForm, Submit } from "@/components/ActionForm";
import { Empty, PageHeader, Section, Stat } from "@/components/ui";
import { recordPayoutAction } from "@/app/actions";

const TZ = "Asia/Kolkata";
const fmt = (iso: string, f: string) => formatInTimeZone(new Date(iso), TZ, f);

export default async function PayoutsPage() {
  const [dues, history] = await Promise.all([doctorDues(), payoutHistory()]);
  const totalDue = dues.reduce((a, d) => a + d.duePaise, 0);
  const totalLater = dues.reduce((a, d) => a + d.upcomingPaise, 0);
  const today = formatInTimeZone(new Date(), TZ, "yyyy-MM-dd");
  const hold = env.payoutHoldHours();

  return (
    <>
      <PageHeader
        title="Payouts"
        sub={`You collect every payment and pay doctors yourself. A consultation is payable ${hold} hours after it ends.`}
        action={totalDue > 0 ? <a href="/admin/payouts/export" className="btn-secondary">Download CSV for bank</a> : undefined}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Ready to pay" value={formatINR(totalDue)} sub={`${dues.filter((d) => d.duePaise > 0).length} doctors`} />
        <Stat label="Payable soon" value={formatINR(totalLater)} sub={`Within the ${hold}-hour waiting period`} />
        <Stat label="Paid this month" value={formatINR(history.filter((p) => p.paid_on >= today.slice(0, 8) + "01").reduce((a, p) => a + p.amount_paise, 0))} />
      </div>

      <div className="space-y-6">
        {dues.filter((d) => d.duePaise > 0).length === 0 && <Empty>Nothing to pay right now.</Empty>}
        {dues
          .filter((d) => d.duePaise > 0)
          .map(({ doctor, due, duePaise, upcomingPaise }) => (
            <Section key={doctor.id} title={doctor.full_name} sub={`${due.length} consultation${due.length === 1 ? "" : "s"} · ${fmt(due[0].starts_at, "d MMM")} – ${fmt(due[due.length - 1].starts_at, "d MMM")}${upcomingPaise ? ` · ${formatINR(upcomingPaise)} more payable soon` : ""}`}>
              <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
                <div>
                  <div className="text-3xl font-semibold tabular-nums">{formatINR(duePaise)}</div>
                  <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                    <div><dt className="text-xs text-slate-500">UPI</dt><dd className="font-medium">{doctor.payout_upi_id ?? <span className="text-amber-700">Not added</span>}</dd></div>
                    <div><dt className="text-xs text-slate-500">Bank</dt><dd className="font-medium">{doctor.bank_account_number ? `${doctor.bank_account_name ?? ""} ${maskAccount(doctor.bank_account_number)} · ${doctor.bank_ifsc ?? ""}` : <span className="text-amber-700">Not added</span>}</dd></div>
                  </dl>
                  <details className="mt-4 rounded-lg border border-slate-200">
                    <summary className="cursor-pointer px-3 py-2 text-sm font-medium">See the {due.length} consultations</summary>
                    <div className="overflow-x-auto border-t border-slate-100">
                      <table className="table">
                        <thead><tr><th>Date</th><th>Patient</th><th>Consultation</th><th className="text-right">Paid</th><th className="text-right">Doctor&apos;s share</th></tr></thead>
                        <tbody>
                          {due.map((b) => (
                            <tr key={b.id}>
                              <td className="whitespace-nowrap">{fmt(b.starts_at, "d MMM, h:mm a")}</td>
                              <td>{b.patient_name}{b.status === "cancelled" && <span className="text-xs text-slate-500"> (no-show)</span>}</td>
                              <td>{b.type_name}</td>
                              <td className="text-right tabular-nums">{formatINR(b.amount_paise)}</td>
                              <td className="text-right tabular-nums">{formatINR(b.doctor_share_paise)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </details>
                </div>
                <ActionForm action={recordPayoutAction} className="space-y-3 rounded-xl bg-slate-50 p-4" confirm={`Record ${formatINR(duePaise)} as paid to ${doctor.full_name}?`}>
                  <input type="hidden" name="doctor_id" value={doctor.id} />
                  <input type="hidden" name="booking_ids" value={due.map((b) => b.id).join(",")} />
                  <p className="text-sm text-slate-600">After you send the money, record it here:</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="label" htmlFor={`m-${doctor.id}`}>Paid by</label>
                      <select id={`m-${doctor.id}`} name="method" className="input" defaultValue={doctor.payout_upi_id ? "upi" : "bank"}>
                        <option value="upi">UPI</option>
                        <option value="bank">Bank transfer</option>
                        <option value="cash">Cash</option>
                        <option value="other">Other</option>
                      </select>
                    </div>
                    <div>
                      <label className="label" htmlFor={`d-${doctor.id}`}>Paid on</label>
                      <input id={`d-${doctor.id}`} type="date" name="paid_on" className="input" defaultValue={today} max={today} />
                    </div>
                  </div>
                  <div>
                    <label className="label" htmlFor={`r-${doctor.id}`}>UTR / reference</label>
                    <input id={`r-${doctor.id}`} name="reference" className="input" placeholder="e.g. 334512908812" />
                  </div>
                  <Submit className="btn-primary w-full" pendingText="Recording…">Mark {formatINR(duePaise)} as paid</Submit>
                </ActionForm>
              </div>
            </Section>
          ))}

        <Section title="Payout history">
          {history.length === 0 ? (
            <Empty>No payouts recorded yet.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="table">
                <thead><tr><th>Paid on</th><th>Doctor</th><th>Consultations</th><th>Method</th><th>Reference</th><th className="text-right">Amount</th></tr></thead>
                <tbody>
                  {history.map((p) => (
                    <tr key={p.id}>
                      <td className="whitespace-nowrap">{formatInTimeZone(new Date(`${p.paid_on}T12:00:00Z`), "UTC", "d MMM yyyy")}</td>
                      <td>{p.doctors?.full_name}</td>
                      <td>{p.booking_count} · {fmt(p.period_from, "d MMM")} – {fmt(p.period_to, "d MMM")}</td>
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
    </>
  );
}
