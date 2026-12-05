import "server-only";
import { formatInTimeZone } from "date-fns-tz";
import { z } from "zod";
import { db, must } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { splitAmount } from "@/lib/money";
import { quote, type ConsultationType } from "@/lib/pricing";
import { addDays, generateSlots, zoned, type Interval } from "@/lib/slots";
import * as rzp from "@/lib/razorpay";
import * as gcal from "@/lib/google";
import type { Booking, Doctor, Patient } from "@/lib/types";

const HOLD_MINUTES = 15;

export function bookingUrl(b: Pick<Booking, "access_token">) {
  return `${env.appUrl()}/b/${b.access_token}`;
}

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
  if (!doctor || !doctor.is_active) throw new Error("This doctor is not taking bookings right now");
  if (!type || !type.is_active) throw new Error("This consultation type is not available");
  return { doctor, type };
}

/** Bookable start times on a date (YYYY-MM-DD, doctor's timezone). */
export async function availableSlots(doctor: Doctor, type: ConsultationType, date: string, requestedMinutes?: number) {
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
    email: z.string().trim().email("Enter a valid email"),
    phone: z.string().trim().regex(/^\+?[0-9 \-]{8,16}$/, "Enter a valid phone number"),
    age: z.number().int().min(0).max(130).optional(),
    gender: z.enum(["female", "male", "other", "undisclosed"]).optional(),
  }),
  reason: z.string().trim().max(1000).default(""),
  consent: z.literal(true, { message: "Please accept the teleconsultation consent" }),
});
export type BookingInput = z.infer<typeof bookingInput>;

const likeExact = (v: string) => v.replace(/[\\%_]/g, (c) => `\\${c}`);

async function findOrCreatePatient(doctorId: string, p: BookingInput["patient"]): Promise<Patient> {
  const existing = must(
    await db()
      .from("patients")
      .select("*")
      .eq("doctor_id", doctorId)
      .ilike("email", likeExact(p.email))
      .ilike("full_name", likeExact(p.fullName))
      .limit(1),
  ) as Patient[];
  if (existing[0]) {
    const updated = must(
      await db()
        .from("patients")
        .update({ phone: p.phone, age: p.age ?? existing[0].age, gender: p.gender ?? existing[0].gender })
        .eq("id", existing[0].id)
        .select("*")
        .single(),
    );
    return updated as Patient;
  }
  return must(
    await db()
      .from("patients")
      .insert({ doctor_id: doctorId, full_name: p.fullName, email: p.email.toLowerCase(), phone: p.phone, age: p.age ?? null, gender: p.gender ?? null })
      .select("*")
      .single(),
  ) as Patient;
}

export async function createBooking(raw: unknown) {
  const input = bookingInput.parse(raw);
  const { doctor, type } = await loadDoctorAndType(input.doctorId, input.typeId);
  const { minutes, amountPaise } = quote(type, input.minutes);

  const startsAt = new Date(input.startsAt);
  const date = formatInTimeZone(startsAt, doctor.timezone, "yyyy-MM-dd");
  await expireStaleHolds(doctor.id);
  const slots = await availableSlots(doctor, type, date, minutes);
  if (!slots.some((s) => s.getTime() === startsAt.getTime())) {
    throw new Error("That time is no longer available. Please pick another slot.");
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
      throw new Error("Someone just booked that time. Please pick another slot.");
    }
    throw new Error(ins.error.message);
  }
  const booking = ins.data as Booking;

  if (free) {
    await confirmBooking(booking.id, null);
    return { booking, free: true as const };
  }

  try {
    const order = await rzp.createOrder(amountPaise, booking.id, {
      booking_id: booking.id,
      doctor: doctor.full_name.slice(0, 200),
      patient: patient.full_name.slice(0, 200),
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
        prefill: { name: patient.full_name, email: patient.email, contact: patient.phone },
      },
    };
  } catch (e) {
    must(await db().from("bookings").update({ status: "expired" }).eq("id", booking.id));
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Payment confirmation (called by the checkout callback AND the webhook; idempotent)
// ---------------------------------------------------------------------------

export async function confirmPaymentForOrder(orderId: string, paymentId: string) {
  const booking = must(
    await db().from("bookings").select("*").eq("razorpay_order_id", orderId).maybeSingle(),
  ) as Booking | null;
  if (!booking) throw new Error("Booking not found for this payment");

  const payment = await rzp.fetchPayment(paymentId);
  if (payment.order_id !== orderId) throw new Error("Payment does not belong to this order");
  if (payment.amount !== booking.amount_paise) throw new Error("Payment amount does not match");
  if (!["captured", "authorized"].includes(payment.status)) throw new Error(`Payment is ${payment.status}`);

  // Paid for a booking that was already cancelled (e.g. by the admin while checkout was open): refund it.
  if (booking.status === "cancelled" && !booking.razorpay_payment_id) {
    const refund = await rzp.refundPayment(paymentId, { booking_id: booking.id, reason: "booking_cancelled" }).catch(() => null);
    must(
      await db()
        .from("bookings")
        .update({ razorpay_payment_id: paymentId, refund_status: refund ? "refunded" : "failed", razorpay_refund_id: refund?.id ?? null })
        .eq("id", booking.id),
    );
    throw new Error("This booking was cancelled. Your payment will be refunded.");
  }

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
    .select("id");

  if (res.error?.message.includes("no_double_booking")) {
    // Paid after the hold ran out and someone else took the slot meanwhile: refund in full.
    if (paymentId) {
      const refund = await rzp.refundPayment(paymentId, { booking_id: bookingId, reason: "slot_taken" }).catch(() => null);
      must(
        await db()
          .from("bookings")
          .update({
            status: "cancelled",
            razorpay_payment_id: paymentId,
            cancel_reason: "Payment arrived after the slot was taken. Refunded automatically.",
            refund_status: refund ? "refunded" : "failed",
            razorpay_refund_id: refund?.id ?? null,
          })
          .eq("id", bookingId),
      );
    }
    throw new Error("This slot was taken while payment was in progress. Your payment will be refunded.");
  }
  if (res.error) throw new Error(res.error.message);

  if (!paymentId) await ensureMeeting(bookingId);
}

export async function runPostPaymentSteps(bookingId: string) {
  await ensureMeeting(bookingId);
  await ensureTransfer(bookingId);
}

async function loadFull(bookingId: string) {
  const b = must(await db().from("bookings").select("*").eq("id", bookingId).single()) as Booking;
  const doctor = must(await db().from("doctors").select("*").eq("id", b.doctor_id).single()) as Doctor;
  const patient = must(await db().from("patients").select("*").eq("id", b.patient_id).single()) as Patient;
  return { b, doctor, patient };
}

/** Creates the calendar event + Meet link once. Safe to call repeatedly. */
export async function ensureMeeting(bookingId: string) {
  const claim = must(
    await db()
      .from("bookings")
      .update({ google_event_id: "creating" })
      .eq("id", bookingId)
      .is("google_event_id", null)
      .in("status", ["confirmed"])
      .select("id"),
  );
  if (!claim.length) return;
  const { b, doctor, patient } = await loadFull(bookingId);
  try {
    if (!doctor.google_calendar_id) throw new Error("Doctor has no Google calendar yet");
    const ev = await gcal.createConsultEvent({
      calendarId: doctor.google_calendar_id,
      bookingId: b.id,
      startsAt: b.starts_at,
      endsAt: b.ends_at,
      timezone: doctor.timezone,
      doctor,
      patient,
      typeName: b.type_name,
      statusUrl: bookingUrl(b),
    });
    must(await db().from("bookings").update({ google_event_id: ev.eventId, meet_link: ev.meetLink }).eq("id", b.id));
  } catch (e) {
    must(await db().from("bookings").update({ google_event_id: null }).eq("id", b.id));
    console.error("ensureMeeting failed", bookingId, e);
  }
}

/** Moves the doctor's share to their Razorpay linked account, on hold. Safe to call repeatedly. */
export async function ensureTransfer(bookingId: string) {
  const { b, doctor } = await loadFull(bookingId);
  if (!b.razorpay_payment_id || b.doctor_share_paise === 0) return;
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
      .in("payout_status", ["none", "manual", "failed"])
      .select("id"),
  );
  if (!claim.length) return;
  try {
    const t = await rzp.transferToDoctor(b.razorpay_payment_id, doctor.razorpay_account_id, b.doctor_share_paise, {
      booking_id: b.id,
    });
    must(await db().from("bookings").update({ payout_status: "on_hold", razorpay_transfer_id: t.id }).eq("id", b.id));
  } catch (e) {
    must(await db().from("bookings").update({ payout_status: "failed" }).eq("id", b.id));
    console.error("ensureTransfer failed", bookingId, e);
  }
}

// ---------------------------------------------------------------------------
// After the consultation
// ---------------------------------------------------------------------------

export async function markCompleted(bookingId: string) {
  must(
    await db().from("bookings").update({ status: "completed" }).eq("id", bookingId).eq("status", "confirmed"),
  );
}

export async function releasePayout(bookingId: string) {
  const { b } = await loadFull(bookingId);
  if (b.payout_status !== "on_hold" || !b.razorpay_transfer_id) throw new Error("Nothing on hold to release");
  if (!["confirmed", "completed"].includes(b.status)) throw new Error("Only for confirmed consultations");
  await rzp.releaseTransfer(b.razorpay_transfer_id);
  must(
    await db().from("bookings").update({ payout_status: "released", status: "completed" }).eq("id", b.id),
  );
}

export async function cancelBooking(bookingId: string, reason: string, refund: boolean) {
  const { b, doctor } = await loadFull(bookingId);
  if (!["pending_payment", "confirmed"].includes(b.status)) throw new Error("This booking can't be cancelled");
  if (b.payout_status === "released" && refund) {
    throw new Error("The doctor's share was already released. Refund it from the Razorpay dashboard.");
  }

  const patch: Partial<Booking> = { status: "cancelled", cancel_reason: reason };
  if (refund && b.razorpay_payment_id) {
    try {
      const r = await rzp.refundPayment(b.razorpay_payment_id, { booking_id: b.id });
      patch.refund_status = "refunded";
      patch.razorpay_refund_id = r.id;
      if (b.razorpay_transfer_id) patch.payout_status = "reversed";
    } catch (e) {
      throw new Error(`Refund failed: ${(e as Error).message}`);
    }
  }
  must(await db().from("bookings").update(patch).eq("id", b.id));

  if (b.google_event_id && b.google_event_id !== "creating" && doctor.google_calendar_id) {
    await gcal.cancelConsultEvent(doctor.google_calendar_id, b.google_event_id).catch((e) =>
      console.error("cancel event failed", e),
    );
  }
}

/**
 * Daily job: expire stale holds, retry missing meetings/transfers, and release the
 * doctor's share once the dispute window after a consultation has passed.
 */
export async function runMaintenance() {
  await expireStaleHolds();
  const report = { retried: 0, released: 0, errors: [] as string[] };

  const needsWork = must(
    await db()
      .from("bookings")
      .select("id")
      .in("status", ["confirmed", "completed"])
      .or("google_event_id.is.null,payout_status.in.(none,failed)")
      .gt("starts_at", new Date(Date.now() - 7 * 86400_000).toISOString())
      .limit(50),
  );
  for (const { id } of needsWork) {
    try {
      await runPostPaymentSteps(id);
      report.retried++;
    } catch (e) {
      report.errors.push(`${id}: ${(e as Error).message}`);
    }
  }

  const cutoff = new Date(Date.now() - env.payoutHoldHours() * 3600_000).toISOString();
  const due = must(
    await db()
      .from("bookings")
      .select("id")
      .in("status", ["confirmed", "completed"])
      .eq("payout_status", "on_hold")
      .lt("ends_at", cutoff)
      .limit(100),
  );
  for (const { id } of due) {
    try {
      await releasePayout(id);
      report.released++;
    } catch (e) {
      report.errors.push(`${id}: ${(e as Error).message}`);
    }
  }
  return report;
}
