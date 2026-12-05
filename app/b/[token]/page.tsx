import { notFound } from "next/navigation";
import { formatInTimeZone } from "date-fns-tz";
import { db, must } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { formatINR } from "@/lib/money";
import { Refresher } from "./Refresher";
import type { Booking } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your consultation", robots: { index: false } };

export default async function BookingStatus({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{32}$/.test(token)) notFound();
  const b = must(
    await db()
      .from("bookings")
      .select("id, status, starts_at, ends_at, minutes, type_name, amount_paise, meet_link, cancel_reason, refund_status, hold_expires_at, patient_name, patient_email, doctors(full_name, specialization, timezone, slug)")
      .eq("access_token", token)
      .maybeSingle(),
  ) as (Pick<Booking, "id" | "status" | "starts_at" | "ends_at" | "minutes" | "type_name" | "amount_paise" | "meet_link" | "cancel_reason" | "refund_status" | "hold_expires_at"> & {
    doctors: { full_name: string; specialization: string; timezone: string; slug: string };
    patient_name: string;
    patient_email: string;
  }) | null;
  if (!b) notFound();
  const tz = b.doctors.timezone;
  const start = new Date(b.starts_at);
  const joinOpen = Date.now() > start.getTime() - 15 * 60_000 && Date.now() < new Date(b.ends_at).getTime() + 30 * 60_000;

  const header = {
    pending_payment: ["Waiting for payment confirmation…", "We'll update this page automatically.", "bg-amber-50 text-amber-900"],
    confirmed: ["Your consultation is booked", `We've emailed ${b.patient_email} a calendar invite with the video link.`, "bg-emerald-50 text-emerald-900"],
    completed: ["Consultation completed", "Thank you. Hope you feel better soon.", "bg-sky-50 text-sky-900"],
    cancelled: ["This consultation was cancelled", b.cancel_reason + (["refunded", "processing", "failed"].includes(b.refund_status) ? " Your payment is being refunded and should reach you in 5–7 working days." : ""), "bg-red-50 text-red-900"],
    expired: ["This booking expired", "Payment wasn't completed in time, so the slot was released.", "bg-slate-100 text-slate-700"],
  }[b.status];

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-10">
      {b.status === "pending_payment" && <Refresher />}
      <div className="mx-auto max-w-lg space-y-4">
        <div className={`rounded-2xl p-5 ${header[2]}`}>
          <h1 className="text-lg font-semibold">{header[0]}</h1>
          <p className="mt-1 text-sm opacity-90">{header[1]}</p>
        </div>
        <div className="card space-y-4">
          <div>
            <div className="text-xs uppercase tracking-wide text-slate-500">Doctor</div>
            <div className="font-semibold">{b.doctors.full_name}</div>
            <div className="text-sm text-slate-500">{b.doctors.specialization}</div>
          </div>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div><div className="text-xs uppercase tracking-wide text-slate-500">Date</div><div className="font-medium">{formatInTimeZone(start, tz, "EEE, d MMM yyyy")}</div></div>
            <div><div className="text-xs uppercase tracking-wide text-slate-500">Time</div><div className="font-medium">{formatInTimeZone(start, tz, "h:mm a")} ({b.minutes} min)</div></div>
            <div><div className="text-xs uppercase tracking-wide text-slate-500">Patient</div><div className="font-medium">{b.patient_name}</div></div>
            <div><div className="text-xs uppercase tracking-wide text-slate-500">Paid</div><div className="font-medium">{formatINR(b.amount_paise)}</div></div>
          </div>
          {b.status === "confirmed" && (
            b.meet_link ? (
              <div className="rounded-xl border border-brand-100 bg-brand-50 p-4">
                <a href={b.meet_link} target="_blank" rel="noreferrer" className={joinOpen ? "btn-primary w-full py-3" : "btn-secondary w-full py-3"}>Join video call</a>
                <p className="mt-2 text-center text-xs text-slate-500">
                  {joinOpen ? "Your doctor will join at the booked time." : "The link works from 15 minutes before your time. Save this page or use the link in your email."}
                </p>
              </div>
            ) : (
              <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Your video link is being prepared and will be emailed to you shortly.</p>
            )
          )}
          {["cancelled", "expired"].includes(b.status) && (
            <a href={`/d/${b.doctors.slug}`} className="btn-primary w-full">Book another time</a>
          )}
        </div>
        <p className="text-center text-xs text-slate-400">Booking ref {b.id.slice(0, 8).toUpperCase()} · {env.platformName()}<br />Need to change your time? Reply to the calendar invite email.</p>
      </div>
    </div>
  );
}
