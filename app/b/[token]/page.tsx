import { notFound } from "next/navigation";
import { formatInTimeZone } from "date-fns-tz";
import { db, must } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { formatINR } from "@/lib/money";
import { Refresher } from "./Refresher";
import { PayLinkButton } from "./PayLinkButton";
import { AddPhotos } from "./AddPhotos";
import { checkoutForLink } from "@/lib/booking";
import { canAddPhotos } from "@/lib/photo-limits";
import { Icon } from "@/components/icons";
import { Spinner } from "@/components/Spinner";
import { TrackBookingStatus, VideoCallLink } from "@/components/Track";
import { Avatar } from "@/components/ui";
import type { Booking } from "@/lib/types";
import { hasSentPrescription } from "@/lib/prescriptions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your consultation", robots: { index: false } };

export default async function BookingStatus({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{32}$/.test(token)) notFound();
  const b = must(
    await db()
      .from("bookings")
      .select("id, status, starts_at, ends_at, minutes, type_name, amount_paise, meet_link, cancel_reason, refund_status, hold_expires_at, patient_name, patient_email, mode, visit_status, queue_only, payment_method, desk_paid_at, photo_paths, doctors(full_name, specialization, timezone, slug)")
      .eq("access_token", token)
      .maybeSingle(),
  ) as (Pick<Booking, "id" | "status" | "starts_at" | "ends_at" | "minutes" | "type_name" | "amount_paise" | "meet_link" | "cancel_reason" | "refund_status" | "hold_expires_at" | "mode" | "visit_status" | "queue_only" | "payment_method" | "desk_paid_at" | "photo_paths"> & {
    doctors: { full_name: string; specialization: string; timezone: string; slug: string };
    patient_name: string;
    patient_email: string;
  }) | null;
  if (!b) notFound();
  const tz = b.doctors.timezone;
  // A video consultation the clinic booked and sent as a payment link.
  const checkout = b.status === "pending_payment" ? await checkoutForLink(token) : null;
  const start = new Date(b.starts_at);
  const hasRx = await hasSentPrescription(b.id);
  const joinOpen = Date.now() > start.getTime() - 15 * 60_000 && Date.now() < new Date(b.ends_at).getTime() + 30 * 60_000;

  const inClinic = b.mode === "in_clinic";
  const dueAtDesk = b.payment_method === "desk" && !b.desk_paid_at && b.amount_paise > 0;
  const refunding = ["refunded", "processing", "failed"].includes(b.refund_status);
  const head: Record<string, { title: string; text: string; tone: "ok" | "wait" | "info" | "bad" }> = {
    pending_payment: { title: "Confirming your payment…", text: "This page updates by itself in a few seconds.", tone: "wait" },
    confirmed: { title: "You're booked", text: inClinic ? (b.queue_only ? "You're in the clinic's queue for an in-clinic visit." : "This is an in-clinic visit. Please come to the clinic at your time.") : `We've sent the calendar invite and video link to ${b.patient_email}`, tone: "ok" },
    completed: { title: "Consultation completed", text: "Thank you. We hope you feel better soon.", tone: "info" },
    cancelled: {
      title: "This consultation was cancelled",
      text: (b.cancel_reason || "") + (refunding ? " Your payment is being refunded and should reach you in 5–7 working days." : ""),
      tone: "bad",
    },
    expired: { title: "This booking expired", text: "Payment wasn't completed in time, so the slot was released.", tone: "bad" },
  };
  const h = checkout
    ? { title: "Pay to confirm your consultation", text: "Your clinic booked this video consultation for you. Pay to confirm it, and the video link is emailed right away.", tone: "info" as const }
    : head[b.status];
  const circle = { ok: "bg-brand-600", wait: "bg-[#F59E0B]", info: "bg-[#2563EB]", bad: "bg-slate-400" }[h.tone];

  return (
    <div className="min-h-screen px-5 py-12">
      {b.status === "pending_payment" && !checkout && <Refresher />}
      <TrackBookingStatus status={b.status} />
      <div className="mx-auto flex max-w-md flex-col gap-6">
        <div className="flex flex-col items-center gap-3.5 text-center">
          <div className={`grid h-16 w-16 place-items-center rounded-full text-white ${circle}`}>
            {h.tone === "ok" || h.tone === "info" ? <Icon.check size={30} /> : h.tone === "wait" ? <Spinner /> : <Icon.cross size={28} />}
          </div>
          <h1 className="text-[28px] font-semibold tracking-[-0.025em]">{h.title}</h1>
          {h.text && <p className="max-w-[320px] text-[15px] leading-normal text-slate-700">{h.text}</p>}
        </div>

        {hasRx && <a href={`/b/${token}/prescription`} className="btn-primary min-h-[54px] w-full rounded-[14px] text-base">Open your prescription</a>}

        <div className="flex flex-col gap-4 rounded-card bg-white p-5">
          <div className="flex items-center gap-3.5">
            <Avatar name={b.doctors.full_name} size="lg" />
            <div className="min-w-0">
              <div className="font-semibold">{b.doctors.full_name}</div>
              <div className="text-[13px] text-slate-700">{b.doctors.specialization}</div>
            </div>
          </div>
          <div className="h-px bg-slate-200" />
          <div className="grid grid-cols-2 gap-4">
            <Fact k="Date" v={formatInTimeZone(start, tz, "EEE, d MMM")} />
            <Fact k="Time" v={b.queue_only ? "Walk-in" : `${formatInTimeZone(start, tz, "h:mm a")} · ${b.minutes} min`} />
            <Fact k="Patient" v={b.patient_name} />
            <Fact k={checkout ? "To pay" : b.status === "cancelled" && refunding ? "Refund" : dueAtDesk ? "Pay at clinic" : "Paid"} v={formatINR(b.amount_paise)} />
          </div>
        </div>

        {checkout && <PayLinkButton checkout={checkout} label={`Pay ${formatINR(b.amount_paise)}`} />}
        {b.status === "confirmed" && !inClinic && (
          b.meet_link ? (
            <div className="flex flex-col gap-2.5">
              <VideoCallLink href={b.meet_link} target="_blank" rel="noreferrer" className={`${joinOpen ? "btn-primary" : "btn-outline"} w-full rounded-[14px] py-4 text-base`}>
                <Icon.video /> Join video call
              </VideoCallLink>
              <p className="text-center text-[13px] text-slate-500">
                {joinOpen ? "Your doctor will join at the booked time." : "The call opens 15 minutes before your time. The link is also in your email."}
              </p>
            </div>
          ) : (
            <p className="rounded-2xl bg-white p-4 text-center text-sm text-slate-600">Your video link is being prepared and will be emailed to you shortly.</p>
          )
        )}
        {canAddPhotos(b) && <AddPhotos token={token} sent={b.photo_paths.length} />}
        {["cancelled", "expired"].includes(b.status) && (
          <a href={`/d/${b.doctors.slug}`} className="btn-primary w-full rounded-[14px] py-4 text-base">Book another time</a>
        )}

        <p className="text-center text-xs leading-relaxed text-slate-500">
          Booking {b.id.slice(0, 8).toUpperCase()} · {env.platformName()}
          <br />
          Need to change the time or cancel? {inClinic ? "Contact the clinic." : "Reply to the invite email."}{" "}
          <a href="/refund-policy" className="underline">Refund policy</a> · <a href="/contact" className="underline">Contact</a>
        </p>
      </div>
    </div>
  );
}

function Fact({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <div className="text-xs text-slate-500">{k}</div>
      <div className="mt-1 font-semibold">{v}</div>
    </div>
  );
}
