import Link from "next/link";
import { db, must } from "@/lib/supabase/admin";
import { expireStaleHolds } from "@/lib/booking";
import { BookingsTable } from "@/components/bookings";
import { PageHeader } from "@/components/ui";

const tabs = [
  { key: "upcoming", label: "Upcoming" },
  { key: "past", label: "Past" },
  { key: "payouts", label: "Payouts pending" },
  { key: "cancelled", label: "Cancelled" },
  { key: "all", label: "All" },
];

export default async function AdminBookings({ searchParams }: { searchParams: Promise<{ tab?: string; doctor?: string }> }) {
  const { tab = "upcoming", doctor } = await searchParams;
  await expireStaleHolds();
  const now = new Date().toISOString();
  let q = db().from("bookings").select("*, patients(full_name, phone), doctors(full_name, timezone)").limit(200);
  if (doctor) q = q.eq("doctor_id", doctor);
  if (tab === "upcoming") q = q.eq("status", "confirmed").gte("ends_at", now).order("starts_at");
  else if (tab === "past") q = q.in("status", ["confirmed", "completed"]).lt("ends_at", now).order("starts_at", { ascending: false });
  else if (tab === "payouts") q = q.in("payout_status", ["on_hold", "manual", "failed", "processing"]).in("status", ["confirmed", "completed"]).order("starts_at");
  else if (tab === "cancelled") q = q.in("status", ["cancelled", "expired"]).order("created_at", { ascending: false });
  else q = q.order("created_at", { ascending: false });
  const rows = must(await q);

  return (
    <>
      <PageHeader title="Consultations" />
      <div className="mb-4 flex flex-wrap gap-1">
        {tabs.map((t) => (
          <Link key={t.key} href={`/admin/bookings?tab=${t.key}${doctor ? `&doctor=${doctor}` : ""}`}
            className={`rounded-full px-3 py-1 text-sm font-medium ${t.key === tab ? "bg-brand-600 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"}`}>
            {t.label}
          </Link>
        ))}
      </div>
      <div className="card p-2"><BookingsTable rows={rows} base="/admin/bookings" showDoctor /></div>
    </>
  );
}
