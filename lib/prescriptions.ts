import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getViewer, requireDoctor, requireDoctorOwner, type Viewer } from "@/lib/auth";
import { BusinessError } from "@/lib/booking";
import { env } from "@/lib/env";
import { db, must } from "@/lib/supabase/admin";
import {
  contentSchema, draftSchema, problems, SIGNATURE_RE,
  type Rx, type RxContent, type RxItem, type RxSnapshot,
} from "@/lib/prescription";
import type { Booking, Doctor, Patient } from "@/lib/types";

/** Reading, signing and sending prescriptions. Only the doctor writes them; only the
 *  doctor, the platform admin and the patient can read them. Clinic staff can't. */

const COLUMNS = "id, status, content, snapshot, sent_at, replaces_id";

export type Letterhead = { signature_path: string; clinic_address: string; contact: string };
export type Medicine = Pick<RxItem, "name" | "form" | "brands" | "caution"> & { strengths: string[] };
export type Template = { id: string; name: string; content: RxContent };

/** The doctor's own booking, for the doctor themself. */
export async function ownBooking(id: string) {
  const v = await requireDoctorOwner();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const b = must(await db().from("bookings").select("*").eq("id", id).eq("doctor_id", v.doctorId).maybeSingle()) as Booking | null;
  return b ? { b, v } : null;
}

export const canPrescribe = (b: Pick<Booking, "status">) => b.status === "confirmed" || b.status === "completed";

export async function currentPrescriptions(bookingId: string) {
  const rows = must(
    await db().from("prescriptions").select(COLUMNS).eq("booking_id", bookingId).in("status", ["draft", "sent"]),
  ) as Rx[];
  return { draft: rows.find((r) => r.status === "draft") ?? null, sent: rows.find((r) => r.status === "sent") ?? null };
}

export async function editorData(b: Booking) {
  const [letterhead, medicines, templates, patient, doctor, earlier, last] = await Promise.all([
    db().from("doctor_letterheads").select("signature_path, clinic_address, contact").eq("doctor_id", b.doctor_id).maybeSingle(),
    db().from("medicines").select("name, form, strengths, brands, caution")
      .eq("is_active", true).or(`doctor_id.is.null,doctor_id.eq.${b.doctor_id}`).order("name").limit(1000),
    db().from("prescription_templates").select("id, name, content").eq("doctor_id", b.doctor_id).order("name"),
    db().from("patients").select("*").eq("id", b.patient_id).single(),
    db().from("doctors").select("*").eq("id", b.doctor_id).single(),
    db().from("bookings").select("id").eq("patient_id", b.patient_id).neq("id", b.id)
      .in("status", ["confirmed", "completed"]).lt("starts_at", b.starts_at).limit(1),
    // The same patient's previous prescription, to start from on a follow-up.
    db().from("prescriptions").select("content, sent_at, bookings!inner(patient_id)").eq("status", "sent").eq("doctor_id", b.doctor_id)
      .eq("bookings.patient_id", b.patient_id).neq("booking_id", b.id).order("sent_at", { ascending: false }).limit(1),
  ]);
  return {
    letterhead: must(letterhead) as Letterhead | null,
    medicines: must(medicines) as Medicine[],
    templates: must(templates) as Template[],
    patient: must(patient) as Patient,
    doctor: must(doctor) as Doctor,
    firstVisit: must(earlier).length === 0,
    last: (must(last) as unknown as { content: RxContent; sent_at: string }[])[0] ?? null,
  };
}

export async function saveDraft(b: Booking, raw: unknown) {
  const content = draftSchema.parse(raw);
  if (!canPrescribe(b)) throw new BusinessError("This consultation can't have a prescription");
  const updated = must(
    await db().from("prescriptions").update({ content }).eq("booking_id", b.id).eq("status", "draft").select("id"),
  );
  if (!updated.length) must(await db().from("prescriptions").insert({ booking_id: b.id, doctor_id: b.doctor_id, content }));
}

export async function sendPrescription(b: Booking, raw: unknown, replaces: string | null) {
  const wrong = problems(draftSchema.parse(raw));
  if (wrong.length) throw new BusinessError(wrong[0]);
  const content = contentSchema.parse(raw);
  const { doctor, patient, letterhead, medicines } = await editorData(b);
  if (!letterhead) throw new BusinessError("Add your signature first");
  const snapshot: RxSnapshot = {
    doctor: {
      name: doctor.full_name,
      qualifications: doctor.qualifications,
      registration: doctor.registration_number,
      council: doctor.medical_council,
      clinicAddress: letterhead.clinic_address,
      contact: letterhead.contact,
    },
    patient: { name: b.patient_name, age: content.age!, gender: patient.gender === "undisclosed" ? null : patient.gender, address: content.address },
    signaturePath: letterhead.signature_path,
    timezone: doctor.timezone,
    online: b.mode === "online",
  };
  const { data, error } = await db().rpc("send_prescription", {
    p_booking_id: b.id, p_doctor_id: b.doctor_id, p_content: content, p_snapshot: snapshot, p_sent_at: new Date().toISOString(), p_replaces: replaces,
  });
  if (error) throw new BusinessError(error.message);

  // Medicines typed by hand are offered next time. Not worth failing a sent prescription over.
  const known = new Set(medicines.map((m) => `${m.name}|${m.form}`.toLowerCase()));
  const own = content.items.filter((i) => !known.has(`${i.name}|${i.form}`.toLowerCase()));
  for (const i of own) {
    const r = await db().from("medicines").insert({ doctor_id: b.doctor_id, category: "Added by the doctor", name: i.name, form: i.form, strengths: i.strength ? [i.strength] : [] });
    if (r.error && r.error.code !== "23505") console.error("saving medicine failed", r.error.message);
  }
  return data as string;
}

export async function saveLetterhead(doctorId: string, l: Letterhead) {
  if (l.signature_path.length > 20000 || !SIGNATURE_RE.test(l.signature_path)) throw new BusinessError("Draw your signature in the box");
  must(
    await db().from("doctor_letterheads").upsert({
      doctor_id: doctorId,
      signature_path: l.signature_path,
      clinic_address: l.clinic_address.trim().slice(0, 200),
      contact: l.contact.trim().slice(0, 120),
      updated_at: new Date().toISOString(),
    }),
  );
}

export async function saveTemplate(doctorId: string, name: string, raw: unknown) {
  const c = draftSchema.parse(raw);
  const clean = name.trim().slice(0, 60);
  if (clean.length < 2) throw new BusinessError("Give it a name");
  if (!c.items.length) throw new BusinessError("Add at least one medicine first");
  // Nothing about this patient goes into the saved copy.
  const content: RxContent = { ...c, allergies: "", age: null, address: "" };
  const r = await db().from("prescription_templates").insert({ doctor_id: doctorId, name: clean, content });
  if (r.error?.code === "23505") throw new BusinessError("You already have one with that name");
  must(r);
}

// ---------------------------------------------------------------------------
// The patient's side. The booking link can be forwarded, so the prescription also needs the
// last 4 digits of the patient's mobile number, remembered on that phone.
// ---------------------------------------------------------------------------

const cookieName = (bookingId: string) => `rx_${bookingId.replace(/-/g, "").slice(0, 12)}`;
const pass = (b: Pick<Booking, "id" | "patient_phone">) =>
  createHmac("sha256", env.supabaseServiceKey()).update(`prescription:${b.id}:${b.patient_phone}`).digest("hex");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

type PatientBooking = Pick<Booking, "id" | "patient_phone" | "patient_name" | "doctor_id">;

export async function bookingByToken(token: string) {
  if (!/^[a-f0-9]{32}$/.test(token)) return null;
  return must(
    await db().from("bookings").select("id, patient_phone, patient_name, doctor_id").eq("access_token", token).maybeSingle(),
  ) as PatientBooking | null;
}

export async function hasSentPrescription(bookingId: string) {
  const r = await db().from("prescriptions").select("id").eq("booking_id", bookingId).eq("status", "sent");
  // The booking page must keep working (payment, video link) whatever happens here.
  if (r.error) console.error("prescription check failed", r.error.message);
  return Boolean(r.data?.length);
}

/** Clinic staff know patients' links and numbers, so they are refused while signed in. */
export async function isStaff() {
  const v: Viewer | null = await getViewer();
  return v?.kind === "doctor" && v.role === "staff";
}

export const UNLOCK_ERRORS = {
  refused: "This prescription can't be opened here",
  digits: "Enter the last 4 digits",
  wrong: "Those digits don't match the number used for this booking",
  wait: "Too many tries. Wait 15 minutes and try again.",
  tomorrow: "Too many tries today. Ask your doctor for help or try again tomorrow.",
  failed: "Something went wrong. Please try again.",
};

/** Remembers this phone when the digits are right, or says what went wrong. */
export async function unlock(token: string, digits: string): Promise<keyof typeof UNLOCK_ERRORS | null> {
  const b = await bookingByToken(token);
  if (!b || (await isStaff())) return "refused";
  if (!/^\d{4}$/.test(digits)) return "digits";
  for (const [key, max, seconds] of [[`rx:${b.id}`, 5, 900], [`rxday:${b.id}`, 15, 86400]] as const) {
    const { data, error } = await db().rpc("hit_rate_limit", { p_key: key, p_max: max, p_window_seconds: seconds });
    if (error) throw new Error(error.message);
    if (data === false) return max === 5 ? "wait" : "tomorrow";
  }
  const phone = b.patient_phone.replace(/\D/g, "");
  if (phone.length < 8 || !same(phone.slice(-4), digits)) return "wrong";
  (await cookies()).set(cookieName(b.id), pass(b), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: `/b/${token}`, maxAge: 30 * 86400,
  });
  return null;
}

export async function isUnlocked(b: PatientBooking) {
  const v = (await cookies()).get(cookieName(b.id))?.value;
  return Boolean(v && same(v, pass(b))) && !(await isStaff());
}

export async function sentPrescription(bookingId: string) {
  return (await currentPrescriptions(bookingId)).sent;
}

/** For the doctor's own copy of the PDF. */
export async function doctorCopy(bookingId: string) {
  const v = await requireDoctor();
  if (v.role === "staff") return null;
  const own = await ownBooking(bookingId);
  return own ? sentPrescription(own.b.id) : null;
}
