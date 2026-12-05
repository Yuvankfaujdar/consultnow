import Link from "next/link";
import { db, must } from "@/lib/supabase/admin";
import { expireStaleHolds } from "@/lib/booking";
import { formatINR } from "@/lib/money";
import { configStatus } from "@/lib/env";
import { googleConnection } from "@/lib/google";
import { BookingsTable } from "@/components/bookings";
import { PageHeader, Section, Stat } from "@/components/ui";

export default async function AdminHome() {
  await expireStaleHolds();
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  const [upcoming, month, doctors, google] = await Promise.all([
    db()
      .from("bookings")
      .select("*, patients(full_name, phone), doctors(full_name, timezone)")
      .eq("status", "confirmed")
      .gte("ends_at", now.toISOString())
      .order("starts_at")
      .limit(10),
    db()
      .from("bookings")
      .select("amount_paise, platform_fee_paise, doctor_share_paise, payout_status")
      .in("status", ["confirmed", "completed"])
      .gte("paid_at", monthStart),
    db().from("doctors").select("id", { count: "exact", head: true }).eq("is_active", true),
    googleConnection().catch(() => null),
  ]);
  const m = must(month);
  const sum = (k: "amount_paise" | "platform_fee_paise" | "doctor_share_paise") => m.reduce((a, r) => a + r[k], 0);
  const pending = m.filter((r) => ["on_hold", "manual", "processing"].includes(r.payout_status)).reduce((a, r) => a + r.doctor_share_paise, 0);
  const cfg = configStatus();
  const todo = [
    !cfg.razorpay && "Add Razorpay API keys",
    !cfg.razorpayWebhook && "Add the Razorpay webhook secret",
    !cfg.google && "Add Google OAuth client keys",
    cfg.google && !google && "Connect your Google account",
    (doctors.count ?? 0) === 0 && "Add your first doctor",
  ].filter(Boolean) as string[];

  return (
    <>
      <PageHeader title="Overview" sub={`This month: ${now.toLocaleString("en-IN", { month: "long", year: "numeric" })}`} />
      {todo.length > 0 && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <div className="font-semibold">Finish setup</div>
          <ul className="mt-1 list-disc pl-5">{todo.map((t) => <li key={t}>{t}</li>)}</ul>
          <Link className="mt-2 inline-block font-semibold underline" href="/admin/settings">Go to settings</Link>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Collected" value={formatINR(sum("amount_paise"))} sub={`${m.length} paid consultations`} />
        <Stat label="Your commission" value={formatINR(sum("platform_fee_paise"))} />
        <Stat label="Doctors' share" value={formatINR(sum("doctor_share_paise"))} />
        <Stat label="Payouts pending" value={formatINR(pending)} sub="On hold or to pay manually" />
      </div>
      <div className="mt-6">
        <Section title="Upcoming consultations">
          <BookingsTable rows={must(upcoming)} base="/admin/bookings" showDoctor />
        </Section>
      </div>
    </>
  );
}
