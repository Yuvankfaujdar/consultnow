import "server-only";
import { formatInTimeZone } from "date-fns-tz";
import { z } from "zod";
import { db, must } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { splitAmount } from "@/lib/money";
import { quote, type ConsultationType } from "@/lib/pricing";
import { addDays, datesWithSlots, generateSlots, todayIn, zoned, type Interval } from "@/lib/slots";
import * as rzp from "@/lib/razorpay";
import * as gcal from "@/lib/google";
import { trackBooking, trackPatientCreated } from "@/lib/analytics";
import type { Booking, Doctor, Patient } from "@/lib/types";

const HOLD_MINUTES = 5;
/** A "processing"/"creating" claim older than this is treated as abandoned (crash) and retried. */
const STALE_CLAIM_MS = 10 * 60_000;
const MAX_LIVE_HOLDS_PER_CONTACT = 2;

/**
 * An expected outcome the patient or admin should see (slot taken, booking cancelled…).
 * Webhooks acknowledge these instead of asking Razorpay to retry.
 */
export class BusinessError extends Error {}

export function bookingUrl(b: Pick<Booking, "access_token">) {
  return `${env.appUrl()}/b/${b.access_token}`;
}

const staleIso = () => new Date(Date.now() - STALE_CLAIM_MS).toISOString();

// ---------------------------------------------------------------------------
// Availability
// ---------------------------------------------------------------------------

/** Marks unpaid holds whose time ran out as expired, so their slots open up again. */
export async function expireStaleHolds(doctorId?: string) {
  let q = db()
    .from("bookings")
    .update({ status: "expired" })
    .eq("status", "pending_payment")
    .lt("hold_expires_at", new Date().toISOString());
  if (doctorId) q = q.eq("doctor_id", doctorId);
  must(await q);
}

async function busyIntervals(doctorId: string, from: Date, to: Date): Promise<Interval[]> {
  const [bookings, off] = await Promise.all([
    db()
      .from("bookings")
      .select("starts_at, blocked_until, status, hold_expires_at")
      .eq("doctor_id", doctorId)
      .in("status", ["pending_payment", "confirmed", "completed"])
      .eq("queue_only", false)
      .lt("starts_at", to.toISOString())
      .gt("blocked_until", from.toISOString()),
    db()
      .from("time_off")
      .select("starts_at, ends_at")
      .eq("doctor_id", doctorId)
      .lt("starts_at", to.toISOString())
      .gt("ends_at", from.toISOString()),
  ]);
  const now = Date.now();
  const live = must(bookings).filter(
    (b) => b.status !== "pending_payment" || (b.hold_expires_at && new Date(b.hold_expires_at).getTime() > now),
  );
  return [
    ...live.map((b) => ({ start: new Date(b.starts_at), end: new Date(b.blocked_until) })),
    ...must(off).map((t) => ({ start: new Date(t.starts_at), end: new Date(t.ends_at) })),
  ];
}

export async function loadDoctorAndType(doctorId: string, typeId: string) {
  const doctor = must(await db().from("doctors").select("*").eq("id", doctorId).maybeSingle()) as Doctor | null;
  const type = must(
    await db().from("consultation_types").select("*").eq("id", typeId).eq("doctor_id", doctorId).maybeSingle(),
  ) as ConsultationType | null;
  if (!doctor || !doctor.is_active || doctor.deactivated_at) throw new BusinessError("This doctor is not taking bookings right now");
  if (!type || !type.is_active) throw new BusinessError("This consultation type is not available");
  return { doctor, type };
}

/** Bookable start times on a date (YYYY-MM-DD, doctor's timezone). */
export async function availableSlots(
  doctor: Doctor,
  type: ConsultationType,
  date: string,
  requestedMinutes?: number,
  opts: { forStaff?: boolean } = {},
) {
  const { minutes } = quote(type, requestedMinutes);
  const rules = must(
    await db().from("availability_rules").select("weekday, start_time, end_time").eq("doctor_id", doctor.id),
  );
  // Look a little either side of the day so buffers at the edges are respected.
  const from = zoned(addDays(date, -1), "00:00", doctor.timezone);
  const to = zoned(addDays(date, 2), "00:00", doctor.timezone);
  const busy = await busyIntervals(doctor.id, from, to);
  return generateSlots({
    date,
    tz: doctor.timezone,
    rules,
    busy,
    durationMinutes: minutes,
    bufferMinutes: doctor.buffer_minutes,
    // Clinic staff can book anything still ahead today, e.g. for a patient at the desk.
    minNoticeMinutes: opts.forStaff ? 0 : doctor.min_notice_minutes,
    bookingWindowDays: doctor.booking_window_days,
  });
}

/** Dates (YYYY-MM-DD, doctor's timezone) a patient can still book. */
export async function openDates(doctor: Doctor, type: ConsultationType, requestedMinutes?: number) {
  const { minutes } = quote(type, requestedMinutes);
  const today = todayIn(doctor.timezone);
  const from = zoned(addDays(today, -1), "00:00", doctor.timezone);
  const to = zoned(addDays(today, doctor.booking_window_days + 2), "00:00", doctor.timezone);
  const [rules, busy] = await Promise.all([
    db().from("availability_rules").select("weekday, start_time, end_time").eq("doctor_id", doctor.id).then(must),
    busyIntervals(doctor.id, from, to),
  ]);
  return datesWithSlots({
    tz: doctor.timezone,
    rules,
    busy,
    durationMinutes: minutes,
    bufferMinutes: doctor.buffer_minutes,
    minNoticeMinutes: doctor.min_notice_minutes,
    bookingWindowDays: doctor.booking_window_days,
  });
}

// ---------------------------------------------------------------------------
// Creating a booking (slot is held while the patient pays)
// ---------------------------------------------------------------------------

export const bookingInput = z.object({
  doctorId: z.string().uuid(),
  typeId: z.string().uuid(),
  startsAt: z.string().datetime(),
  minutes: z.number().int().positive().optional(),
  patient: z.object({
    fullName: z.string().trim().min(2, "Enter the patient's full name").max(120),
    email: z.string().trim().toLowerCase().email("Enter a valid email"),
    phone: z.string().trim().regex(/^\+?[0-9 \-]{8,16}$/, "Enter a valid phone number"),
    age: z.number({ message: "Enter the patient's age" }).int().min(0).max(130),
    gender: z.enum(["female", "male", "other", "undisclosed"]).optional(),
  }),
  reason: z.string().trim().max(1000).default(""),
  consent: z.literal(true, { message: "Please accept the teleconsultation consent" }),
  /** Token of the patient's own unpaid booking that this one takes over from. */
  replaces: z.string().regex(/^[a-f0-9]{32}$/).optional(),
  /** Anonymous analytics id of this browser. A bad value is dropped, never an error. */
  deviceId: z.string().regex(/^[\w-]{8,64}$/).optional().catch(undefined),
});
export type BookingInput = z.infer<typeof bookingInput>;

const normName = (x: string) => x.trim().replace(/\s+/g, " ").toLowerCase();
const normPhone = (x: string) => x.replace(/[^0-9+]/g, "");

/**
 * Links the booking to a patient record for the doctor's history. Matches exactly on
 * email + name. Public input never modifies an existing record; the contact details
 * typed for this booking are stored on the booking itself.
 */
async function findOrCreatePatient(doctorId: string, p: BookingInput["patient"]): Promise<Patient> {
  const sameEmail = must(
    await db().from("patients").select("*").eq("doctor_id", doctorId).eq("email", p.email).limit(50),
  ) as Patient[];
  const match = sameEmail.find((x) => normName(x.full_name) === normName(p.fullName));
  if (match) return match;
  const patient = must(
    await db()
      .from("patients")
      .insert({ doctor_id: doctorId, full_name: p.fullName, email: p.email, phone: normPhone(p.phone), age: p.age ?? null, gender: p.gender ?? null })
      .select("*")
      .single(),
  ) as Patient;
  trackPatientCreated(patient.id, doctorId, "patient");
  return patient;
}

async function rateLimit(key: string, max: number, windowSeconds: number) {
  const { data, error } = await db().rpc("hit_rate_limit", { p_key: key, p_max: max, p_window_seconds: windowSeconds });
  if (error) throw new Error(error.message);
  if (data === false) throw new BusinessError("Too many booking attempts. Please wait a while and try again.");
}

export async function createBooking(raw: unknown, meta: { ip: string }) {
  const input = bookingInput.parse(raw);
  const phone = normPhone(input.patient.phone);
  await rateLimit(`book:ip:${meta.ip}`, 20, 3600);
  await rateLimit(`book:contact:${input.patient.email}`, 8, 3600);

  const { doctor, type } = await loadDoctorAndType(input.doctorId, input.typeId);
  const { minutes, amountPaise } = quote(type, input.minutes);

  await expireStaleHolds(doctor.id);
  if (input.replaces) {
    must(
      await db().from("bookings").update({ status: "expired" })
        .eq("access_token", input.replaces).eq("doctor_id", doctor.id).eq("source", "patient").eq("status", "pending_payment"),
    );
  }
  const [byEmail, byPhone] = await Promise.all([
    db().from("bookings").select("id").eq("doctor_id", doctor.id).eq("status", "pending_payment").eq("patient_email", input.patient.email),
    db().from("bookings").select("id").eq("doctor_id", doctor.id).eq("status", "pending_payment").eq("patient_phone", phone),
  ]);
  const liveHolds = new Set([...must(byEmail), ...must(byPhone)].map((r) => r.id));
  if (liveHolds.size >= MAX_LIVE_HOLDS_PER_CONTACT) {
    throw new BusinessError("You already have a booking waiting for payment. Complete it, or wait 5 minutes and try again.");
  }

  const startsAt = new Date(input.startsAt);
  const date = formatInTimeZone(startsAt, doctor.timezone, "yyyy-MM-dd");
  const slots = await availableSlots(doctor, type, date, minutes);
  if (!slots.some((s) => s.getTime() === startsAt.getTime())) {
    throw new BusinessError("That time is no longer available. Please pick another slot.");
  }

  const patient = await findOrCreatePatient(doctor.id, input.patient);
  const endsAt = new Date(startsAt.getTime() + minutes * 60_000);
  const blockedUntil = new Date(endsAt.getTime() + doctor.buffer_minutes * 60_000);
  const split = splitAmount(amountPaise, doctor.commission_bps);
  const free = amountPaise === 0;

  const ins = await db()
    .from("bookings")
    .insert({
      doctor_id: doctor.id,
      patient_id: patient.id,
      patient_name: input.patient.fullName,
      patient_email: input.patient.email,
      patient_phone: phone,
      consultation_type_id: type.id,
      type_name: type.name,
      pricing_mode: type.pricing_mode,
      minutes,
      starts_at: startsAt.toISOString(),
      ends_at: endsAt.toISOString(),
      blocked_until: blockedUntil.toISOString(),
      amount_paise: amountPaise,
      platform_fee_paise: split.platformFeePaise,
      doctor_share_paise: split.doctorSharePaise,
      status: "pending_payment",
      hold_expires_at: new Date(Date.now() + HOLD_MINUTES * 60_000).toISOString(),
      reason: input.reason,
      consent_at: new Date().toISOString(),
    })
    .select("*")
    .single();
  if (ins.error) {
    if (ins.error.message.includes("no_double_booking")) {
      throw new BusinessError("Someone just booked that time. Please pick another slot.");
    }
    throw new Error(ins.error.message);
  }
  const booking = ins.data as Booking;
  trackBooking("Booking Created", booking.id, {}, input.deviceId);

  if (free) {
    await confirmBooking(booking.id, null);
    return { booking, free: true as const };
  }

  try {
    const order = await rzp.createOrder(amountPaise, booking.id, {
      booking_id: booking.id,
      doctor: doctor.full_name.slice(0, 200),
      patient: input.patient.fullName.slice(0, 200),
    });
    must(await db().from("bookings").update({ razorpay_order_id: order.id }).eq("id", booking.id));
    return {
      booking: { ...booking, razorpay_order_id: order.id },
      free: false as const,
      checkout: {
        key: env.razorpayKeyId(),
        orderId: order.id,
        amount: amountPaise,
        name: env.platformName(),
        description: `${type.name} with ${doctor.full_name}`,
        prefill: { name: input.patient.fullName, email: input.patient.email, contact: phone },
      },
    };
  } catch (e) {
    must(await db().from("bookings").update({ status: "expired" }).eq("id", booking.id).eq("status", "pending_payment"));
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Payment confirmation (browser callback, webhook and daily reconciliation; idempotent)
// ---------------------------------------------------------------------------

async function loadBooking(bookingId: string) {
  return must(await db().from("bookings").select("*").eq("id", bookingId).single()) as Booking;
}

export async function confirmPaymentForOrder(orderId: string, paymentId: string) {
  const booking = must(
    await db().from("bookings").select("*").eq("razorpay_order_id", orderId).maybeSingle(),
  ) as Booking | null;
  if (!booking) throw new BusinessError("Booking not found for this payment");

  const payment = await rzp.fetchPayment(paymentId);
  if (payment.order_id !== orderId) throw new BusinessError("Payment does not belong to this order");
  if (payment.amount !== booking.amount_paise) throw new BusinessError("Payment amount does not match");
  if (!["captured", "authorized"].includes(payment.status)) throw new BusinessError(`Payment is ${payment.status}`);

  await confirmBooking(booking.id, paymentId);
  if (payment.status === "captured") await runPostPaymentSteps(booking.id);
  else await ensureMeeting(booking.id);
  return booking.id;
}

async function confirmBooking(bookingId: string, paymentId: string | null) {
  const res = await db()
    .from("bookings")
    .update({
      status: "confirmed",
      razorpay_payment_id: paymentId,
      paid_at: paymentId ? new Date().toISOString() : null,
      hold_expires_at: null,
    })
    .eq("id", bookingId)
    .in("status", ["pending_payment", "expired"])
    .is("razorpay_payment_id", null)
    .select("id");

  if (res.error?.message.includes("no_double_booking")) {
    // Paid after the hold ran out and someone else took the slot meanwhile.
    if (paymentId) {
      must(
        await db()
          .from("bookings")
          .update({ status: "cancelled", razorpay_payment_id: paymentId, cancel_reason: "Payment arrived after the slot was taken. Refunded automatically." })
          .eq("id", bookingId)
          .is("razorpay_payment_id", null),
      );
      await refundBooking(bookingId);
    }
    throw new BusinessError("This slot was taken while payment was in progress. Your payment will be refunded.");
  }
  if (res.error) throw new Error(res.error.message);

  if (!res.data?.length && paymentId) {
    const b = await loadBooking(bookingId);
    // The payment arrived for a booking that was cancelled before it was paid: refund it.
    if (b.status === "cancelled" && b.razorpay_payment_id === null) {
      const set = must(
        await db().from("bookings").update({ razorpay_payment_id: paymentId }).eq("id", bookingId).is("razorpay_payment_id", null).select("id"),
      );
      if (set.length) await refundBooking(bookingId);
      throw new BusinessError("This booking was cancelled. Your payment will be refunded.");
    }
    // A second, different payment for the same order (rare): refund that payment directly.
    if (b.razorpay_payment_id && b.razorpay_payment_id !== paymentId) {
      const p = await rzp.fetchPayment(paymentId);
      if (p.status === "captured") {
        await rzp.refundPayment(paymentId, { booking_id: bookingId, reason: "duplicate_payment" }).catch((e) => {
          console.error("duplicate payment refund failed", paymentId, e);
          throw e;
        });
      }
      throw new BusinessError("This booking was already paid. The extra payment will be refunded.");
    }
    // Same payment seen again (verify + webhook, replays): nothing to do.
    return;
  }
  // Only the call that changed the row gets here with data, so each booking counts once.
  if (res.data?.length) trackBooking("Booking Confirmed", bookingId);
  if (!paymentId) await ensureMeeting(bookingId);
}

export async function runPostPaymentSteps(bookingId: string) {
  await ensureMeeting(bookingId);
  await ensureTransfer(bookingId);
}

async function loadFull(bookingId: string) {
  const b = await loadBooking(bookingId);
  const doctor = must(await db().from("doctors").select("*").eq("id", b.doctor_id).single()) as Doctor;
  return { b, doctor };
}

/** Creates the calendar event + Meet link once. Safe to call repeatedly or concurrently. */
export async function ensureMeeting(bookingId: string) {
  const claim = must(
    await db()
      .from("bookings")
      .update({ google_event_id: "creating" })
      .eq("id", bookingId)
      .eq("status", "confirmed")
      .eq("mode", "online")
      .or(`google_event_id.is.null,and(google_event_id.eq.creating,updated_at.lt.${staleIso()})`)
      .select("id"),
  );
  if (!claim.length) return;
  const { b, doctor } = await loadFull(bookingId);
  try {
    if (!doctor.google_calendar_id) throw new Error("Doctor has no Google calendar yet");
    const ev =
      (await gcal.findConsultEvent(doctor.google_calendar_id, b.id)) ??
      (await gcal.createConsultEvent({
        calendarId: doctor.google_calendar_id,
        bookingId: b.id,
        startsAt: b.starts_at,
        endsAt: b.ends_at,
        timezone: doctor.timezone,
        doctor,
        patient: { full_name: b.patient_name, email: b.patient_email },
        typeName: b.type_name,
        statusUrl: bookingUrl(b),
      }));
    const saved = must(
      await db()
        .from("bookings")
        .update({ google_event_id: ev.eventId, meet_link: ev.meetLink })
        .eq("id", b.id)
        .eq("status", "confirmed")
        .select("id"),
    );
    if (!saved.length) {
      // Cancelled while the event was being created: withdraw the invite.
      await gcal.cancelConsultEvent(doctor.google_calendar_id, ev.eventId).catch((e) => console.error("withdraw invite failed", e));
      await db().from("bookings").update({ google_event_id: null }).eq("id", b.id).eq("google_event_id", "creating");
    }
  } catch (e) {
    await db().from("bookings").update({ google_event_id: null }).eq("id", b.id).eq("google_event_id", "creating");
    console.error("ensureMeeting failed", bookingId, e);
  }
}

/** Moves the doctor's share to their Razorpay linked account, on hold. Never creates a second transfer. */
export async function ensureTransfer(bookingId: string) {
  const { b, doctor } = await loadFull(bookingId);
  if (!b.razorpay_payment_id || b.doctor_share_paise === 0 || b.refund_status !== "none") return;
  if (!["confirmed", "completed"].includes(b.status)) return;
  if (!doctor.razorpay_account_id) {
    if (b.payout_status === "none") {
      must(await db().from("bookings").update({ payout_status: "manual" }).eq("id", b.id).eq("payout_status", "none"));
    }
    return;
  }
  const claim = must(
    await db()
      .from("bookings")
      .update({ payout_status: "processing" })
      .eq("id", b.id)
      .eq("refund_status", "none")
      .or(`payout_status.in.(none,manual,failed),and(payout_status.eq.processing,updated_at.lt.${staleIso()})`)
      .select("id"),
  );
  if (!claim.length) return;
  try {
    const existing = (await rzp.listPaymentTransfers(b.razorpay_payment_id)).find(
      (t) =>
        !Array.isArray(t.notes) &&
        t.notes?.booking_id === b.id &&
        !["failed", "reversed", "partially_reversed"].includes(t.status ?? "") &&
        !(t.amount_reversed && t.amount_reversed > 0),
    );
    const t =
      existing ??
      (await rzp.transferToDoctor(b.razorpay_payment_id, doctor.razorpay_account_id, b.doctor_share_paise, { booking_id: b.id }));
    must(
      await db()
        .from("bookings")
        .update({ payout_status: t.on_hold ? "on_hold" : "released", razorpay_transfer_id: t.id })
        .eq("id", b.id),
    );
  } catch (e) {
    await db().from("bookings").update({ payout_status: "failed" }).eq("id", b.id).eq("payout_status", "processing");
    console.error("ensureTransfer failed", bookingId, e);
  }
}

/** Full refund to the patient (pulls back any transfer to the doctor). Claimed atomically, retried daily. */
export async function refundBooking(bookingId: string) {
  const claim = must(
    await db()
      .from("bookings")
      .update({ refund_status: "processing" })
      .eq("id", bookingId)
      .not("razorpay_payment_id", "is", null)
      .not("payout_status", "in", "(released,processing)")
      .or(`refund_status.in.(none,failed),and(refund_status.eq.processing,updated_at.lt.${staleIso()})`)
      .select("razorpay_payment_id, razorpay_transfer_id, payout_status"),
  ) as { razorpay_payment_id: string; razorpay_transfer_id: string | null; payout_status: string }[];
  if (!claim.length) return;
  const { razorpay_payment_id: paymentId, razorpay_transfer_id: transferId } = claim[0];
  // Refunded: nothing is owed to the doctor any more.
  const payoutAfterRefund = transferId ? { payout_status: "reversed" } : claim[0].payout_status === "manual" ? { payout_status: "none" } : {};
  try {
    const r = await rzp.refundPayment(paymentId, { booking_id: bookingId });
    must(
      await db()
        .from("bookings")
        .update({ refund_status: "refunded", razorpay_refund_id: r.id, ...payoutAfterRefund })
        .eq("id", bookingId),
    );
    trackBooking("Booking Refunded", bookingId);
  } catch (e) {
    // Already refunded by an earlier attempt whose response was lost?
    const p = await rzp.fetchPayment(paymentId).catch(() => null);
    const done = p?.status === "refunded";
    await db()
      .from("bookings")
      .update({ refund_status: done ? "refunded" : "failed", ...(done ? payoutAfterRefund : {}) })
      .eq("id", bookingId);
    if (done) trackBooking("Booking Refunded", bookingId);
    if (!done) throw new Error(`Refund failed: ${(e as Error).message}. It will be retried daily.`);
  }
}

// ---------------------------------------------------------------------------
// After the consultation
// ---------------------------------------------------------------------------

export async function markCompleted(bookingId: string) {
  const done = must(await db().from("bookings").update({ status: "completed" }).eq("id", bookingId).eq("status", "confirmed").select("id, visit_status"));
  // Visits finished in the clinic queue were already counted there.
  if (done.length && done[0].visit_status !== "done") trackBooking("Consultation Completed", bookingId);
}

/**
 * Releases the doctor's held share. Allowed for confirmed/completed consultations and
 * for cancellations without a refund (e.g. patient no-show).
 */
export async function releasePayout(bookingId: string) {
  const claim = must(
    await db()
      .from("bookings")
      .update({ payout_status: "processing" })
      .eq("id", bookingId)
      .eq("payout_status", "on_hold")
      .eq("refund_status", "none")
      .in("status", ["confirmed", "completed", "cancelled"])
      .not("razorpay_transfer_id", "is", null)
      .select("razorpay_transfer_id"),
  ) as { razorpay_transfer_id: string }[];
  if (!claim.length) throw new BusinessError("Nothing on hold to release for this consultation");
  try {
    await rzp.releaseTransfer(claim[0].razorpay_transfer_id);
  } catch (e) {
    await db().from("bookings").update({ payout_status: "on_hold" }).eq("id", bookingId).eq("payout_status", "processing");
    throw e;
  }
  must(await db().from("bookings").update({ payout_status: "released" }).eq("id", bookingId).eq("payout_status", "processing"));
  await markCompleted(bookingId);
}

export async function cancelBooking(bookingId: string, reason: string, refund: boolean) {
  const { b, doctor } = await loadFull(bookingId);
  if (!["pending_payment", "confirmed"].includes(b.status)) throw new BusinessError("This booking can't be cancelled");
  if (refund && b.payout_status === "released") {
    throw new BusinessError("The doctor has already been paid for this consultation. Refund the patient from the Razorpay dashboard and recover the amount from the doctor.");
  }
  if (refund && b.payout_status === "processing") {
    throw new BusinessError("A payout for this consultation is being processed. Try again in a few minutes.");
  }

  // Only cancel if nothing changed since we read it (e.g. a payment arriving meanwhile).
  let q = db().from("bookings").update({ status: "cancelled", cancel_reason: reason }).eq("id", b.id).eq("status", b.status);
  q = b.razorpay_payment_id ? q.eq("razorpay_payment_id", b.razorpay_payment_id) : q.is("razorpay_payment_id", null);
  const updated = must(await q.select("id"));
  if (!updated.length) throw new BusinessError("This booking just changed (a payment may have arrived). Reload the page and try again.");
  trackBooking("Booking Cancelled", b.id, { refund_requested: refund && Boolean(b.razorpay_payment_id) });

  if (b.google_event_id && b.google_event_id !== "creating" && doctor.google_calendar_id) {
    await gcal.cancelConsultEvent(doctor.google_calendar_id, b.google_event_id).catch((e) => console.error("cancel event failed", e));
  }
  if (refund && b.razorpay_payment_id) await refundBooking(b.id);
}

// ---------------------------------------------------------------------------
// Daily job
// ---------------------------------------------------------------------------

/**
 * Expires stale holds, recovers payments whose confirmation was missed, retries
 * Meet links, transfers and refunds, and releases the doctor's share once the
 * dispute window after a consultation has passed.
 */
export async function runMaintenance() {
  await expireStaleHolds();
  const report = { recovered: 0, retried: 0, refunds: 0, released: 0, errors: [] as string[] };
  const attempt = async (id: string, fn: () => Promise<unknown>, key: "recovered" | "retried" | "refunds" | "released") => {
    try {
      if ((await fn()) !== false) report[key]++;
    } catch (e) {
      report.errors.push(`${id}: ${(e as Error).message}`);
    }
  };
  const since = (days: number) => new Date(Date.now() - days * 86400_000).toISOString();

  // 1. Paid at Razorpay but never confirmed here (tab closed and webhook failed).
  const unconfirmed = must(
    await db()
      .from("bookings")
      .select("id, razorpay_order_id")
      .in("status", ["pending_payment", "expired", "cancelled"])
      .not("razorpay_order_id", "is", null)
      .is("razorpay_payment_id", null)
      .gt("created_at", since(3))
      .order("created_at")
      .limit(50),
  ) as { id: string; razorpay_order_id: string }[];
  for (const r of unconfirmed) {
    await attempt(r.id, async () => {
      const paid = (await rzp.listOrderPayments(r.razorpay_order_id)).find((p) => ["captured", "authorized"].includes(p.status));
      if (!paid) return false;
      await confirmPaymentForOrder(r.razorpay_order_id, paid.id).catch((e) => {
        if (!(e instanceof BusinessError)) throw e; // business outcomes (refunded etc.) are handled
      });
    }, "recovered");
  }

  // 2. Missing Meet links.
  const noMeeting = must(
    await db()
      .from("bookings")
      .select("id")
      .eq("status", "confirmed")
      .eq("mode", "online")
      .or(`google_event_id.is.null,and(google_event_id.eq.creating,updated_at.lt.${staleIso()})`)
      .gt("ends_at", new Date().toISOString())
      .order("starts_at")
      .limit(50),
  );
  for (const { id } of noMeeting) await attempt(id, () => ensureMeeting(id), "retried");

  // 3. Missing or failed transfers.
  const noTransfer = must(
    await db()
      .from("bookings")
      .select("id")
      .in("status", ["confirmed", "completed"])
      .not("razorpay_payment_id", "is", null)
      .gt("doctor_share_paise", 0)
      .eq("refund_status", "none")
      .or(`payout_status.in.(none,failed),and(payout_status.eq.processing,updated_at.lt.${staleIso()})`)
      .gt("created_at", since(30))
      .order("starts_at")
      .limit(50),
  );
  for (const { id } of noTransfer) await attempt(id, () => ensureTransfer(id), "retried");

  // 4. Refunds that failed or were interrupted.
  const refunds = must(
    await db()
      .from("bookings")
      .select("id")
      .not("razorpay_payment_id", "is", null)
      .or(`refund_status.eq.failed,and(refund_status.eq.processing,updated_at.lt.${staleIso()})`)
      .order("created_at")
      .limit(50),
  );
  for (const { id } of refunds) await attempt(id, () => refundBooking(id), "refunds");

  // 5. Release the doctor's share after the dispute window.
  const cutoff = new Date(Date.now() - env.payoutHoldHours() * 3600_000).toISOString();
  const due = must(
    await db()
      .from("bookings")
      .select("id")
      .in("status", ["confirmed", "completed", "cancelled"])
      .eq("payout_status", "on_hold")
      .eq("refund_status", "none")
      .lt("ends_at", cutoff)
      .order("ends_at")
      .limit(100),
  );
  for (const { id } of due) await attempt(id, () => releasePayout(id), "released");

  return report;
}

// ---------------------------------------------------------------------------
// Clinic queue: visits added by the doctor's staff
// ---------------------------------------------------------------------------

const LINK_HOLD_MINUTES = 30;

export const staffBookingInput = z.object({
  typeId: z.string().uuid(),
  mode: z.enum(["in_clinic", "online"]),
  /** "next" = walk-in, next in line (in clinic only); otherwise an ISO start time. */
  when: z.union([z.literal("next"), z.string().datetime()]),
  patient: z.object({
    fullName: z.string().trim().min(2, "Enter the patient's name").max(120),
    phone: z.string().trim().regex(/^\+?[0-9 \-]{8,16}$/, "Enter a valid mobile number"),
    email: z.union([z.literal(""), z.string().trim().toLowerCase().email("Enter a valid email")]).default(""),
    age: z.number().int().min(0).max(130).optional(),
    gender: z.enum(["female", "male", "other", "undisclosed"]).optional(),
  }),
  reason: z.string().trim().max(1000).default(""),
  /** link: patient pays online by link · desk_paid: paid at the clinic · desk_later: will pay at the desk · free */
  payment: z.enum(["link", "desk_paid", "desk_later", "free"]),
});
export type StaffBookingInput = z.infer<typeof staffBookingInput>;

/** Day bounds in the doctor's timezone for a booking time. */
export function queueDay(at: Date, tz: string) {
  const date = formatInTimeZone(at, tz, "yyyy-MM-dd");
  return { date, from: zoned(date, "00:00", tz), to: zoned(addDays(date, 1), "00:00", tz) };
}

export async function assignQueueTokens(doctorId: string, at: Date, tz: string) {
  const d = queueDay(at, tz);
  const { error } = await db().rpc("assign_queue_tokens", {
    p_doctor_id: doctorId,
    p_date: d.date,
    p_from: d.from.toISOString(),
    p_to: d.to.toISOString(),
  });
  if (error) throw new Error(error.message);
}

/** Last patient record for this mobile number at this doctor's practice, for auto-fill. */
export async function findPatientByPhone(doctorId: string, phone: string) {
  const last10 = normPhone(phone).replace(/\D/g, "").slice(-10);
  if (last10.length < 10) return null;
  const rows = must(
    await db().from("patients").select("*").eq("doctor_id", doctorId).like("phone", `%${last10}`).order("created_at", { ascending: false }).limit(1),
  ) as Patient[];
  if (!rows[0]) return null;
  const last = must(
    await db()
      .from("bookings")
      .select("starts_at, reason, type_name")
      .eq("patient_id", rows[0].id)
      .in("status", ["confirmed", "completed"])
      .order("starts_at", { ascending: false })
      .limit(1),
  ) as { starts_at: string; reason: string; type_name: string }[];
  return { patient: rows[0], last: last[0] ?? null };
}

async function findOrCreatePatientByPhone(doctorId: string, p: StaffBookingInput["patient"]): Promise<Patient> {
  const phone = normPhone(p.phone);
  const same = must(await db().from("patients").select("*").eq("doctor_id", doctorId).eq("phone", phone).limit(50)) as Patient[];
  const match = same.find((x) => normName(x.full_name) === normName(p.fullName));
  if (match) {
    // Staff confirmed these details with the patient, so keep the record up to date.
    const patch: Partial<Patient> = {};
    if (p.email && !match.email) patch.email = p.email;
    if (p.age != null) patch.age = p.age;
    if (p.gender) patch.gender = p.gender;
    if (Object.keys(patch).length) must(await db().from("patients").update(patch).eq("id", match.id));
    return { ...match, ...patch };
  }
  const patient = must(
    await db()
      .from("patients")
      .insert({ doctor_id: doctorId, full_name: p.fullName, email: p.email, phone, age: p.age ?? null, gender: p.gender ?? null })
      .select("*")
      .single(),
  ) as Patient;
  trackPatientCreated(patient.id, doctorId, "staff");
  return patient;
}

/**
 * Adds a visit from the clinic desk. In-clinic and desk-paid visits carry no platform
 * commission (the money never passes through us); a payment link works like an online
 * booking. Video visits get the same Meet link and calendar invite as online bookings.
 */
export async function createStaffBooking(doctorId: string, raw: unknown, createdBy: string) {
  const input = staffBookingInput.parse(raw);
  // Staff may book even while online booking is paused, and may use hidden (clinic-only) types.
  const doctor = must(await db().from("doctors").select("*").eq("id", doctorId).single()) as Doctor;
  const type = must(
    await db().from("consultation_types").select("*").eq("id", input.typeId).eq("doctor_id", doctorId).maybeSingle(),
  ) as ConsultationType | null;
  if (doctor.deactivated_at) throw new BusinessError("This doctor has been deactivated");
  if (!type) throw new BusinessError("Pick a consultation type");
  const online = input.mode === "online";
  if (online && !input.patient.email) throw new BusinessError("Add the patient's email. The video link is sent there.");
  if (input.when === "next" && online) throw new BusinessError("Pick a time for a video call");
  if (input.payment === "link" && !online) throw new BusinessError("Payment links are for video calls. Choose Pay at desk.");

  const { minutes, amountPaise: price } = quote(type);
  const amountPaise = input.payment === "free" ? 0 : price;
  const queueOnly = input.when === "next";
  let startsAt: Date;
  if (queueOnly) {
    startsAt = new Date(Math.floor(Date.now() / 60_000) * 60_000);
  } else {
    await expireStaleHolds(doctor.id);
    startsAt = new Date(input.when);
    const slots = await availableSlots(doctor, type, formatInTimeZone(startsAt, doctor.timezone, "yyyy-MM-dd"), minutes, { forStaff: true });
    if (!slots.some((s) => s.getTime() === startsAt.getTime())) throw new BusinessError("That time was just taken. Pick another one.");
  }
  const endsAt = new Date(startsAt.getTime() + minutes * 60_000);
  const blockedUntil = queueOnly ? endsAt : new Date(endsAt.getTime() + doctor.buffer_minutes * 60_000);
  const viaRazorpay = input.payment === "link" && amountPaise > 0;
  const split = viaRazorpay ? splitAmount(amountPaise, doctor.commission_bps) : { platformFeePaise: 0, doctorSharePaise: amountPaise };
  const patient = await findOrCreatePatientByPhone(doctor.id, input.patient);
  const now = new Date().toISOString();

  const ins = await db()
    .from("bookings")
    .insert({
      doctor_id: doctor.id,
      patient_id: patient.id,
      patient_name: input.patient.fullName,
      patient_email: input.patient.email,
      patient_phone: normPhone(input.patient.phone),
      consultation_type_id: type.id,
      type_name: type.name,
      pricing_mode: type.pricing_mode,
      minutes,
      starts_at: startsAt.toISOString(),
      ends_at: endsAt.toISOString(),
      blocked_until: blockedUntil.toISOString(),
      amount_paise: amountPaise,
      platform_fee_paise: split.platformFeePaise,
      doctor_share_paise: split.doctorSharePaise,
      status: viaRazorpay ? "pending_payment" : "confirmed",
      hold_expires_at: viaRazorpay ? new Date(Date.now() + LINK_HOLD_MINUTES * 60_000).toISOString() : null,
      reason: input.reason,
      consent_at: now,
      mode: input.mode,
      source: "staff",
      created_by: createdBy,
      queue_only: queueOnly,
      visit_status: queueOnly ? "waiting" : "booked",
      payment_method: viaRazorpay ? "razorpay" : amountPaise === 0 ? "free" : "desk",
      desk_paid_at: input.payment === "desk_paid" && amountPaise > 0 ? now : null,
    })
    .select("*")
    .single();
  if (ins.error) {
    if (ins.error.message.includes("no_double_booking")) throw new BusinessError("That time was just taken. Pick another one.");
    throw new Error(ins.error.message);
  }
  let booking = ins.data as Booking;
  trackBooking("Booking Created", booking.id);
  if (!viaRazorpay) trackBooking("Booking Confirmed", booking.id);
  await assignQueueTokens(doctor.id, startsAt, doctor.timezone);

  if (viaRazorpay) {
    try {
      const order = await rzp.createOrder(amountPaise, booking.id, {
        booking_id: booking.id,
        doctor: doctor.full_name.slice(0, 200),
        patient: input.patient.fullName.slice(0, 200),
      });
      must(await db().from("bookings").update({ razorpay_order_id: order.id }).eq("id", booking.id));
      booking = { ...booking, razorpay_order_id: order.id };
    } catch (e) {
      must(await db().from("bookings").update({ status: "expired" }).eq("id", booking.id).eq("status", "pending_payment"));
      throw e;
    }
  } else if (online) {
    await ensureMeeting(booking.id);
  }
  const fresh = await loadBooking(booking.id);
  return { booking: fresh, payUrl: viaRazorpay ? bookingUrl(fresh) : null };
}

/** Checkout details for a staff payment link opened by the patient. */
export async function checkoutForLink(token: string) {
  const b = must(
    await db().from("bookings").select("*, doctors(full_name)").eq("access_token", token).maybeSingle(),
  ) as (Booking & { doctors: { full_name: string } }) | null;
  if (!b || b.status !== "pending_payment" || !b.razorpay_order_id || b.source !== "staff") return null;
  if (b.hold_expires_at && new Date(b.hold_expires_at).getTime() < Date.now()) return null;
  return {
    key: env.razorpayKeyId(),
    orderId: b.razorpay_order_id,
    amount: b.amount_paise,
    name: env.platformName(),
    description: `${b.type_name} with ${b.doctors.full_name}`,
    prefill: { name: b.patient_name, email: b.patient_email, contact: b.patient_phone },
  };
}
