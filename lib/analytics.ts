import "server-only";
import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { db, must } from "@/lib/supabase/admin";
import type { Booking } from "@/lib/types";

/**
 * Server-side Mixpanel events. Rules:
 * - Never send health details or anything that identifies a patient: no names, contact
 *   details, age, gender, reasons, notes, photos or consultation names. Ids only.
 * - Sent after the response, and failures are only logged, so analytics can't slow down
 *   or break a booking. Without NEXT_PUBLIC_MIXPANEL_TOKEN nothing is sent.
 */

type Props = Record<string, string | number | boolean | null | undefined>;
export type UserType = "patient" | "doctor" | "staff" | "admin";

const token = () => process.env.NEXT_PUBLIC_MIXPANEL_TOKEN?.trim();
const host = () => (process.env.NEXT_PUBLIC_MIXPANEL_API_HOST?.trim() || "https://api.mixpanel.com").replace(/\/$/, "");

function later(fn: () => Promise<void>) {
  if (!token()) return;
  const task = () => fn().catch((e) => console.error("analytics failed", (e as Error).message));
  try {
    after(task);
  } catch {
    void task(); // not inside a request
  }
}

async function send(path: "/track" | "/engage", body: unknown) {
  // ip=0: don't work out a location from the server's address.
  const res = await fetch(`${host()}${path}?ip=0&verbose=1`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/plain" },
    body: JSON.stringify([body]),
    signal: AbortSignal.timeout(5000),
  });
  const text = await res.text();
  if (!res.ok || !/"status":\s*1/.test(text)) throw new Error(`Mixpanel ${path} ${res.status}: ${text.slice(0, 200)}`);
}

const event = (name: string, userId: string, time: number, props: Props) => ({
  event: name,
  properties: { token: token(), time, $insert_id: randomUUID(), distinct_id: userId, $user_id: userId, ...props },
});

/** An action by a signed-in user, or any event whose person is already known. */
export function track(name: string, userId: string, props: Props = {}) {
  const time = Date.now();
  later(() => send("/track", event(name, userId, time, props)));
}

/** A new person: sets their profile and sends the matching event. */
function created(name: string, userId: string, eventProps: Props, profile: Props) {
  track(name, userId, eventProps);
  const at = new Date().toISOString();
  later(() => send("/engage", { $token: token(), $distinct_id: userId, $ip: "0", $set: { ...profile, $created: at } }));
}

export function trackUserCreated(userId: string, userType: Exclude<UserType, "patient">, doctorId?: string) {
  const props = { user_type: userType, doctor_id: doctorId };
  created("User Created", userId, props, props);
}

export function trackPatientCreated(patientId: string, doctorId: string, source: Booking["source"]) {
  created(
    "Patient Created",
    patientId,
    { doctor_id: doctorId, source },
    { user_type: "patient", doctor_id: doctorId, first_booking_source: source },
  );
}

/**
 * A booking event, counted against the patient. `deviceId` is the anonymous browser id:
 * sending it once with the patient id joins their earlier browsing to them.
 */
export function trackBooking(name: string, bookingId: string, extra: Props = {}, deviceId?: string) {
  const time = Date.now();
  later(async () => {
    const b = must(
      await db()
        .from("bookings")
        .select("patient_id, doctor_id, consultation_type_id, pricing_mode, minutes, amount_paise, platform_fee_paise, mode, source, payment_method")
        .eq("id", bookingId)
        .single(),
    );
    await send(
      "/track",
      event(name, b.patient_id, time, {
        booking_id: bookingId,
        doctor_id: b.doctor_id,
        consultation_type_id: b.consultation_type_id,
        pricing_mode: b.pricing_mode,
        minutes: b.minutes,
        amount: b.amount_paise / 100,
        platform_fee: b.platform_fee_paise / 100,
        mode: b.mode,
        source: b.source,
        payment_method: b.payment_method,
        ...extra,
        ...(deviceId ? { $device_id: deviceId } : {}),
      }),
    );
  });
}
