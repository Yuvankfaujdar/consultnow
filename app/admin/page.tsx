import Link from "next/link";
import { db, must } from "@/lib/supabase/admin";
import { expireStaleHolds } from "@/lib/booking";
import { formatINR } from "@/lib/money";
import { configStatus } from "@/lib/env";
import { googleConnection } from "@/lib/google";
import { BookingsTable } from "@/components/bookings";
import { Notice, PageHeader, Section, Stat } from "@/components/ui";

export default async function AdminHome() {
  await expireStaleHolds();
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  const [upcoming, month, doctors, google] = await Promise.all([
    db()
      .from("bookings")
      .select("*, doctors(full_name, timezone)")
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
      <PageHeader
        eyebrow={now.toLocaleString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" })}
        title="Today"
        sub={`Numbers below are for ${now.toLocaleString("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" })}.`}
      />
      {todo.length > 0 && (
        <div className="mb-6">
          <Notice tone="amber" title="Finish setup">
            <ul className="list-disc pl-5">{todo.map((t) => <li key={t}>{t}</li>)}</ul>
            <Link className="mt-2 inline-block font-semibold underline" href="/admin/settings">Go to settings</Link>
          </Notice>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat dark label="Collected" value={formatINR(sum("amount_paise"))} sub={`${m.length} paid consultations`} />
        <Stat label="Your commission" value={formatINR(sum("platform_fee_paise"))} />
        <Stat label="Doctors' share" value={formatINR(sum("doctor_share_paise"))} />
        <Stat label="Payouts pending" value={formatINR(pending)} sub="See the Payouts page" />
      </div>
      <div className="mt-5">
        <Section title="Upcoming consultations" action={<Link href="/admin/bookings" className="link text-sm">See all</Link>}>
          <BookingsTable rows={must(upcoming)} base="/admin/bookings" showDoctor />
        </Section>
      </div>
    </>
  );
}
