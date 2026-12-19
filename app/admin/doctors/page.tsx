import Link from "next/link";
import { db, must } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { Badge, Empty, PageHeader } from "@/components/ui";
import type { Doctor } from "@/lib/types";

export default async function DoctorsPage() {
  const all = must(await db().from("doctors").select("*").order("created_at", { ascending: false })) as Doctor[];
  // Deactivated doctors go to the bottom.
  const doctors = [...all.filter((d) => !d.deactivated_at), ...all.filter((d) => d.deactivated_at)];
  return (
    <>
      <PageHeader title="Doctors" sub="Each doctor gets their own booking page to share with patients." action={<Link href="/admin/doctors/new" className="btn-primary">Add doctor</Link>} />
      {doctors.length === 0 ? (
        <Empty>No doctors yet. <Link className="link" href="/admin/doctors/new">Add the first one</Link>.</Empty>
      ) : (
        <div className="overflow-x-auto rounded-card bg-white px-6 py-2">
          <table className="table">
            <thead>
              <tr><th>Doctor</th><th>Booking page</th><th>Commission</th><th>Setup</th><th /></tr>
            </thead>
            <tbody>
              {doctors.map((d) => (
                <tr key={d.id} className={d.deactivated_at ? "opacity-60" : undefined}>
                  <td>
                    <div className="font-semibold">{d.full_name}</div>
                    <div className="text-xs text-slate-500">{d.specialization || d.qualifications}</div>
                  </td>
                  <td><a className="link text-xs" href={`/d/${d.slug}`} target="_blank" rel="noreferrer">{env.appUrl().replace(/^https?:\/\//, "")}/d/{d.slug}</a></td>
                  <td className="tabular-nums">{d.commission_bps / 100}%</td>
                  <td className="space-x-1">
                    {d.deactivated_at ? <Badge color="red">Deactivated</Badge> : !d.is_active && <Badge color="slate">Not taking bookings</Badge>}
                    {d.google_calendar_id ? <Badge color="green">Calendar</Badge> : <Badge color="amber">No calendar</Badge>}
                    {d.razorpay_account_id || d.payout_upi_id || d.bank_account_number ? <Badge color="green">Payout details</Badge> : <Badge color="amber">No payout details</Badge>}
                  </td>
                  <td className="text-right"><Link className="link" href={`/admin/doctors/${d.id}`}>Manage</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
