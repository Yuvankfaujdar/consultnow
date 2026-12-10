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
  let q = db().from("bookings").select("*, doctors(full_name, timezone)").limit(200);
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
      <div className="mb-5 inline-flex flex-wrap gap-1 rounded-[13px] bg-[#ECEAE7] p-1">
        {tabs.map((t) => (
          <Link key={t.key} href={`/admin/bookings?tab=${t.key}${doctor ? `&doctor=${doctor}` : ""}`}
            className={`rounded-[10px] px-3.5 py-2 text-sm ${t.key === tab ? "bg-white font-semibold text-ink shadow-soft" : "font-medium text-slate-700 hover:bg-white/60"}`}>
            {t.label}
          </Link>
        ))}
      </div>
      <div className="rounded-card bg-white px-6 py-2"><BookingsTable rows={rows} base="/admin/bookings" showDoctor /></div>
    </>
  );
}
