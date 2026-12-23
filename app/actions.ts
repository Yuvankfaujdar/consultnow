"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  assertCanActOnBooking,
  assertCanManageDoctor,
  assertCanManageStaff,
  assertCanSeeBooking,
  requireAdmin,
  requireAdminOwner,
} from "@/lib/auth";
import { db, must } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { formatINR, percentToBps, rupeesToPaise } from "@/lib/money";
import { recordPayout } from "@/lib/payouts";
import { track, trackUserCreated } from "@/lib/analytics";
import { zoned } from "@/lib/slots";
import * as booking from "@/lib/booking";
import * as gcal from "@/lib/google";
import type { ActionResult } from "@/components/ActionForm";
import { shortSlugCandidates, slugify } from "@/lib/slug";
import { WEEKDAYS, type Booking, type Doctor } from "@/lib/types";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const n = (fd: FormData, k: string) => {
  const v = s(fd, k);
  return v === "" ? null : Number(v);
};

async function run(fn: () => Promise<string | void>): Promise<ActionResult> {
  try {
    const ok = await fn();
    return { ok: ok || "Saved" };
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: string }).digest).startsWith("NEXT_REDIRECT")) throw e;
    return { error: friendlyError((e as Error).message) };
  }
}

function friendlyError(m: string) {
  if (/invalid_grant/i.test(m)) return "The Google connection has expired. Reconnect Google in Admin → Settings, then try again.";
  return m;
}

function revalidateDoctor(doctorId: string) {
  revalidatePath(`/admin/doctors/${doctorId}`);
  revalidatePath("/doctor/settings");
}

// ---------------------------------------------------------------------------
// Doctors (admin only)
// ---------------------------------------------------------------------------

/** The shortest free booking link for a name, shown as the form auto-fills it. */
export async function suggestSlug(name: string): Promise<string> {
  await requireAdmin();
  return name.trim() ? freeSlug(name, null) : "";
}

async function freeSlug(name: string, exceptId: string | null) {
  const cands = shortSlugCandidates(name);
  const { data } = await db().from("doctors").select("id, slug").in("slug", cands);
  const taken = new Set((data ?? []).filter((r) => r.id !== exceptId).map((r) => r.slug));
  return cands.find((x) => !taken.has(x)) ?? slugify(name);
}


export async function saveDoctor(_: ActionResult, fd: FormData): Promise<ActionResult> {
  let createdId: string | null = null;
  let setupNotes: SetupNote[] = [];
  const res = await run(async () => {
    const v = await requireAdmin();
    const id = s(fd, "id");
    const fullName = s(fd, "full_name");
    const row = {
      full_name: fullName,
      slug:
        (s(fd, "slug_auto") === "1" ? "" : slugify(s(fd, "slug"))) || (await freeSlug(fullName, s(fd, "id") || null)),
      qualifications: s(fd, "qualifications"),
      specialization: s(fd, "specialization"),
      registration_number: s(fd, "registration_number"),
      medical_council: s(fd, "medical_council"),
      experience_years: n(fd, "experience_years"),
      languages: s(fd, "languages").split(",").map((x) => x.trim()).filter(Boolean),
      bio: s(fd, "bio"),
      email: s(fd, "email").toLowerCase(),
      phone: s(fd, "phone") || null,
      timezone: s(fd, "timezone") || "Asia/Kolkata",
      razorpay_account_id: s(fd, "razorpay_account_id") || null,
      payout_upi_id: s(fd, "payout_upi_id") || null,
      bank_account_name: s(fd, "bank_account_name") || null,
      bank_account_number: s(fd, "bank_account_number").replace(/\s/g, "") || null,
      bank_ifsc: s(fd, "bank_ifsc").toUpperCase() || null,
      commission_bps: percentToBps(s(fd, "commission_percent") || "0"),
      buffer_minutes: n(fd, "buffer_minutes") ?? 5,
      min_notice_minutes: n(fd, "min_notice_minutes") ?? 120,
      booking_window_days: n(fd, "booking_window_days") ?? 30,
      can_self_manage: fd.get("can_self_manage") === "on",
      is_active: fd.get("is_active") === "on",
    };
    if (!row.full_name || !row.registration_number || !row.medical_council || !row.email) {
      throw new Error("Name, email, registration number and medical council are required");
    }
    if (row.bank_ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(row.bank_ifsc)) throw new Error("IFSC looks like HDFC0001234");
    if (row.payout_upi_id && !/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(row.payout_upi_id)) throw new Error("UPI ID looks like name@okhdfcbank");
    if (row.razorpay_account_id && !/^acc_[A-Za-z0-9]+$/.test(row.razorpay_account_id)) {
      throw new Error("Razorpay linked account id looks like acc_XXXXXXXX");
    }
    const photo = await savePhoto(fd, id || null);
    const withPhoto = photo === undefined ? row : { ...row, photo_url: photo };
    const r = id
      ? await db().from("doctors").update(withPhoto).eq("id", id).select("id").single()
      : await db().from("doctors").insert(withPhoto).select("id").single();
    if (r.error) {
      if (r.error.message.includes("doctors_slug_key")) throw new Error("That page link is already used by another doctor");
      throw new Error(r.error.message);
    }
    if (!id) {
      createdId = r.data.id;
      track("Doctor Created", v.userId, { doctor_id: r.data.id });
      setupNotes = await finishNewDoctor(r.data.id, fd);
    }
    revalidateDoctor(r.data.id);
    revalidatePath("/admin/doctors");
  });
  if (createdId) redirect(`/admin/doctors/${createdId}?created=1&notes=${encodeURIComponent(JSON.stringify(setupNotes))}`);
  return res;
}

type SetupNote = { ok: boolean; text: string };

/**
 * After a new doctor is created: add their first consultation and weekly hours (both
 * optional), create and share their Google calendar, and email the login invite. A step
 * that fails doesn't undo the doctor; the doctor page shows it so it can be retried.
 */
async function finishNewDoctor(doctorId: string, fd: FormData): Promise<SetupNote[]> {
  const notes: SetupNote[] = [];
  const step = async (fn: () => Promise<string | null>, failLabel: string) => {
    try {
      const t = await fn();
      if (t) notes.push({ ok: true, text: t });
    } catch (e) {
      notes.push({ ok: false, text: `${failLabel}: ${friendlyError((e as Error).message)}` });
    }
  };

  await step(async () => {
    const all = (k: string) => fd.getAll(k).map(String);
    const [names, modes, durations, prices, perMin, mins, maxs] = ["c_name", "c_mode", "c_duration", "c_price", "c_per_minute", "c_min", "c_max"].map(all);
    const clamp = (x: number, d: number) => Math.min(240, Math.max(1, Math.round(x) || d));
    const rows = names
      .map((name, i) => {
        const perMinute = modes[i] === "per_minute";
        const lo = clamp(Number(mins[i]), 1);
        const hi = Math.max(lo, clamp(Number(maxs[i]), 30));
        return {
          name: name.trim() || "Online consultation",
          perMinute,
          price: (perMinute ? perMin[i] : prices[i])?.trim() ?? "",
          duration: clamp(Number(durations[i]), 15),
          lo,
          hi,
        };
      })
      .filter((c) => c.price);
    if (!rows.length) return null;
    must(
      await db().from("consultation_types").insert(
        rows.map((c, i) => ({
          doctor_id: doctorId,
          name: c.name,
          description: "",
          pricing_mode: c.perMinute ? "per_minute" : "slot",
          duration_minutes: c.perMinute ? null : c.duration,
          price_paise: c.perMinute ? null : rupeesToPaise(c.price),
          per_minute_paise: c.perMinute ? rupeesToPaise(c.price) : null,
          min_minutes: c.perMinute ? c.lo : null,
          max_minutes: c.perMinute ? c.hi : null,
          minute_step: c.perMinute ? (c.hi - c.lo <= 15 ? 1 : 5) : 5,
          is_active: true,
          sort_order: i,
        })),
      ),
    );
    return `Added ${rows.map((c) => `"${c.name}" at ${formatINR(rupeesToPaise(c.price))}${c.perMinute ? "/min" : ""}`).join(", ")}`;
  }, "Couldn't add the consultations");

  await step(async () => {
    const rows = weeklyRows(doctorId, fd);
    if (!rows.length) return null;
    must(await db().from("availability_rules").insert(rows));
    return "Weekly hours saved";
  }, "Couldn't save the weekly hours");

  const doctor = must(await db().from("doctors").select("*").eq("id", doctorId).single()) as Doctor;
  await step(async () => {
    if (!(await gcal.googleConnection())) throw new Error("Google isn't connected yet. Connect it in Admin → Settings");
    const calendarId = await gcal.createDoctorCalendar(doctor);
    must(await db().from("doctors").update({ google_calendar_id: calendarId }).eq("id", doctor.id));
    return `Calendar created and shared with ${doctor.email}`;
  }, "Couldn't create the calendar");

  await step(() => sendDoctorInvite(doctor), "Couldn't send the login invite");
  return notes;
}

/**
 * Deactivating keeps every booking, note and payout, but takes the booking page down,
 * stops new bookings and blocks the doctor's and their staff's logins.
 */
export async function setDoctorActive(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const v = await requireAdmin();
    const id = s(fd, "doctor_id");
    const activate = s(fd, "activate") === "1";
    must(
      await db()
        .from("doctors")
        .update(activate ? { deactivated_at: null, is_active: true } : { deactivated_at: new Date().toISOString(), is_active: false })
        .eq("id", id),
    );
    track("Doctor Status Changed", v.userId, { doctor_id: id, active: activate });
    revalidateDoctor(id);
    revalidatePath("/admin/doctors");
    revalidatePath("/admin");
    return activate ? "Doctor reactivated. Their booking page and logins work again." : "Doctor deactivated. Their booking page and logins are switched off.";
  });
}

export async function setupDoctorCalendar(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const doctor = must(await db().from("doctors").select("*").eq("id", s(fd, "doctor_id")).single()) as Doctor;
    if (doctor.google_calendar_id) {
      await gcal.shareCalendar(doctor.google_calendar_id, doctor.email);
      return `Calendar shared again with ${doctor.email}`;
    }
    const calendarId = await gcal.createDoctorCalendar(doctor);
    must(await db().from("doctors").update({ google_calendar_id: calendarId }).eq("id", doctor.id));
    revalidateDoctor(doctor.id);
    return `Calendar created and shared with ${doctor.email}`;
  });
}

export async function inviteDoctorLogin(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const doctor = must(await db().from("doctors").select("id, email").eq("id", s(fd, "doctor_id")).single());
    const msg = await sendDoctorInvite(doctor);
    revalidatePath(`/admin/doctors/${doctor.id}`);
    return msg;
  });
}

/** Emails the doctor a link to set their password, and links the login to the doctor. */
async function sendDoctorInvite(doctor: { id: string; email: string }) {
  const redirectTo = `${env.appUrl()}/auth/callback?next=/auth/set-password`;
  if (env.adminEmails().includes(doctor.email)) {
    throw new Error("This doctor's email is an admin email. Give the doctor a different email.");
  }
  const inv = await db().auth.admin.inviteUserByEmail(doctor.email, { redirectTo });
  let userId = inv.data.user?.id;
  if (inv.error) {
    // Already has an account: link it and send a password-reset link instead.
    userId = (await findAuthUserId(doctor.email)) ?? undefined;
    if (!userId) throw new Error(inv.error.message);
    if (await isTeamLogin(userId)) {
      throw new Error("This email already belongs to clinic staff or an admin team member. Give the doctor a different email.");
    }
    const r = await db().auth.resetPasswordForEmail(doctor.email, { redirectTo });
    if (r.error) throw new Error(r.error.message);
  }
  const known = must(await db().from("doctor_users").select("user_id").eq("user_id", userId!).maybeSingle());
  must(await db().from("doctor_users").upsert({ user_id: userId!, doctor_id: doctor.id, role: "owner", email: doctor.email }));
  if (!known) trackUserCreated(userId!, "doctor", doctor.id);
  return `Login invite emailed to ${doctor.email}`;
}

async function findAuthUserId(email: string) {
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await db().auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(error.message);
    const hit = data.users.find((u) => u.email?.toLowerCase() === email);
    if (hit) return hit.id;
    if (data.users.length < 200) break;
  }
  return null;
}

/**
 * Creates (or resets) the doctor's login with a password the admin chooses, without
 * sending any email. The doctor must pick their own password on first sign-in.
 */
export async function setTemporaryPassword(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const doctor = must(await db().from("doctors").select("id, email").eq("id", s(fd, "doctor_id")).single());
    const email = String(doctor.email).toLowerCase();
    const password = String(fd.get("temp_password") ?? "");
    if (password.length < 8) throw new Error("Use at least 8 characters for the temporary password");
    if (env.adminEmails().includes(email)) {
      throw new Error("This doctor's email is an admin email, so it would open the admin panel. Give the doctor a different email first.");
    }
    const meta = { must_change_password: true };
    let userId = await findAuthUserId(email);
    if (userId && (await isTeamLogin(userId))) {
      throw new Error("This email already belongs to clinic staff or an admin team member. Give the doctor a different email.");
    }
    if (userId) {
      const r = await db().auth.admin.updateUserById(userId, { password, email_confirm: true, user_metadata: meta });
      if (r.error) throw new Error(r.error.message);
    } else {
      const r = await db().auth.admin.createUser({ email, password, email_confirm: true, user_metadata: meta });
      if (r.error) throw new Error(r.error.message);
      userId = r.data.user.id;
    }
    // One login belongs to one doctor.
    const known = must(await db().from("doctor_users").delete().eq("user_id", userId).select("user_id")).length > 0;
    must(await db().from("doctor_users").insert({ user_id: userId, doctor_id: doctor.id, role: "owner", email }));
    if (!known) trackUserCreated(userId, "doctor", doctor.id);
    revalidatePath(`/admin/doctors/${doctor.id}`);
    return `Login ready. The doctor signs in at ${env.appUrl()}/login with ${email} and this temporary password, then chooses their own.`;
  });
}

// ---------------------------------------------------------------------------
// Pricing, availability, time off (admin, or doctor with self-manage on)
// ---------------------------------------------------------------------------

export async function saveConsultationType(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const doctorId = s(fd, "doctor_id");
    const v = await assertCanManageDoctor(doctorId);
    const id = s(fd, "id");
    const mode = s(fd, "pricing_mode") as "slot" | "per_minute";
    const row = {
      doctor_id: doctorId,
      name: s(fd, "name"),
      description: s(fd, "description"),
      pricing_mode: mode,
      duration_minutes: mode === "slot" ? n(fd, "duration_minutes") : null,
      price_paise: mode === "slot" ? rupeesToPaise(s(fd, "price")) : null,
      per_minute_paise: mode === "per_minute" ? rupeesToPaise(s(fd, "per_minute_price")) : null,
      min_minutes: mode === "per_minute" ? n(fd, "min_minutes") : null,
      max_minutes: mode === "per_minute" ? n(fd, "max_minutes") : null,
      minute_step: n(fd, "minute_step") ?? 5,
      is_active: fd.get("is_active") === "on",
      sort_order: n(fd, "sort_order") ?? 0,
    };
    if (!row.name) throw new Error("Give this consultation a name");
    if (mode === "slot" && !row.duration_minutes) throw new Error("Enter the slot length in minutes");
    if (mode === "per_minute" && (!row.min_minutes || !row.max_minutes)) throw new Error("Enter minimum and maximum minutes");
    const r = id
      ? await db().from("consultation_types").update(row).eq("id", id).eq("doctor_id", doctorId)
      : await db().from("consultation_types").insert(row);
    if (r.error) throw new Error(r.error.message.includes("check") ? "Please check the numbers (durations 1–240 min, max ≥ min)" : r.error.message);
    track("Consultation Type Saved", v.userId, { doctor_id: doctorId, pricing_mode: mode, is_new: !id });
    revalidateDoctor(doctorId);
  });
}

export async function deleteConsultationType(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const doctorId = s(fd, "doctor_id");
    await assertCanManageDoctor(doctorId);
    const r = await db().from("consultation_types").delete().eq("id", s(fd, "id")).eq("doctor_id", doctorId);
    if (r.error) {
      // Has bookings: keep history, just hide it.
      must(await db().from("consultation_types").update({ is_active: false }).eq("id", s(fd, "id")).eq("doctor_id", doctorId));
      revalidateDoctor(doctorId);
      return "It has past bookings, so it was hidden instead of deleted";
    }
    revalidateDoctor(doctorId);
    return "Deleted";
  });
}

/** Parses "09:00-13:00, 17:00-20:30" */
function parseRanges(text: string) {
  if (!text.trim()) return [];
  return text.split(",").map((part) => {
    const m = part.trim().match(/^(\d{1,2})[:.](\d{2})\s*[-–to]+\s*(\d{1,2})[:.](\d{2})$/);
    if (!m) throw new Error(`Couldn't read "${part.trim()}". Use the format 09:00-13:00`);
    const [, h1, m1, h2, m2] = m;
    const start = `${h1.padStart(2, "0")}:${m1}`;
    const end = `${h2.padStart(2, "0")}:${m2}`;
    if (Number(h1) > 23 || Number(h2) > 24 || end <= start) throw new Error(`"${part.trim()}" is not a valid time range`);
    return { start, end };
  });
}

/** Reads day_0 … day_6 ("10:00-13:00, 17:00-20:00") into availability rows. */
function weeklyRows(doctorId: string, fd: FormData) {
  const rows: { doctor_id: string; weekday: number; start_time: string; end_time: string }[] = [];
  for (let wd = 0; wd < 7; wd++) {
    const ranges = parseRanges(s(fd, `day_${wd}`)).sort((a, b) => a.start.localeCompare(b.start));
    ranges.forEach((r, i) => {
      if (i > 0 && r.start < ranges[i - 1].end) throw new Error(`Two time ranges overlap on ${WEEKDAYS[wd]}`);
    });
    for (const r of ranges) rows.push({ doctor_id: doctorId, weekday: wd, start_time: r.start, end_time: r.end === "24:00" ? "23:59" : r.end });
  }
  return rows;
}

const PHOTO_BUCKET = "doctor-photos";

/**
 * Stores the photo the form resized in the browser (a JPEG data URL in `photo_data`) in
 * Supabase Storage and returns its public URL. Returns null when the photo was removed and
 * undefined when nothing changed.
 */
async function savePhoto(fd: FormData, doctorId: string | null): Promise<string | null | undefined> {
  const data = s(fd, "photo_data");
  if (!data) return s(fd, "photo_remove") === "1" ? null : undefined;
  const m = data.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
  if (!m) throw new Error("Couldn't read the photo. Try another JPG or PNG.");
  const bytes = Buffer.from(m[1], "base64");
  if (bytes.length > 1_500_000) throw new Error("That photo is too large. Try a smaller one.");
  const path = `${doctorId ?? "new"}/${crypto.randomUUID()}.jpg`;
  const up = await db().storage.from(PHOTO_BUCKET).upload(path, bytes, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
  if (up.error) throw new Error(`Couldn't upload the photo: ${up.error.message}`);
  return db().storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;
}

export async function saveAvailability(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const doctorId = s(fd, "doctor_id");
    const v = await assertCanManageDoctor(doctorId);
    const rows = weeklyRows(doctorId, fd);
    must(await db().from("availability_rules").delete().eq("doctor_id", doctorId));
    if (rows.length) must(await db().from("availability_rules").insert(rows));
    track("Availability Saved", v.userId, { doctor_id: doctorId });
    revalidateDoctor(doctorId);
    return "Weekly hours saved";
  });
}

export async function addTimeOff(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const doctorId = s(fd, "doctor_id");
    const v = await assertCanManageDoctor(doctorId);
    const tz = must(await db().from("doctors").select("timezone").eq("id", doctorId).single()).timezone as string;
    const from = s(fd, "from_date");
    const to = s(fd, "to_date") || from;
    if (!from) throw new Error("Pick a start date");
    const startsAt = zoned(from, s(fd, "from_time") || "00:00", tz);
    const endsAt = s(fd, "to_time") ? zoned(to, s(fd, "to_time"), tz) : zoned(to, "23:59", tz);
    if (endsAt <= startsAt) throw new Error("The end must be after the start");
    must(
      await db().from("time_off").insert({
        doctor_id: doctorId,
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
        reason: s(fd, "reason"),
      }),
    );
    track("Time Off Added", v.userId, { doctor_id: doctorId });
    revalidateDoctor(doctorId);
    return "Time off added. Existing bookings in this period are not cancelled automatically.";
  });
}

export async function deleteTimeOff(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const doctorId = s(fd, "doctor_id");
    await assertCanManageDoctor(doctorId);
    must(await db().from("time_off").delete().eq("id", s(fd, "id")).eq("doctor_id", doctorId));
    revalidateDoctor(doctorId);
    return "Removed";
  });
}

// ---------------------------------------------------------------------------
// Bookings
// ---------------------------------------------------------------------------

/** strict: notes, cancellations and refunds are for the doctor and admins, not clinic staff. */
async function loadBookingFor(fd: FormData, strict = false) {
  const b = must(await db().from("bookings").select("*").eq("id", s(fd, "booking_id")).single()) as Booking;
  const viewer = strict ? await assertCanActOnBooking(b.doctor_id) : await assertCanSeeBooking(b.doctor_id);
  return { b, viewer };
}

function revalidateBooking(id: string) {
  revalidatePath(`/admin/bookings/${id}`);
  revalidatePath(`/doctor/bookings/${id}`);
  revalidatePath("/admin/bookings");
  revalidatePath("/doctor");
}

export async function saveNotes(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { b, viewer } = await loadBookingFor(fd, true);
    must(
      await db().from("bookings").update({ doctor_notes: s(fd, "doctor_notes"), prescription: s(fd, "prescription") }).eq("id", b.id),
    );
    track("Notes Saved", viewer.userId, { doctor_id: b.doctor_id, has_prescription: Boolean(s(fd, "prescription")) });
    revalidateBooking(b.id);
    return "Notes saved";
  });
}

export async function completeBooking(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { b } = await loadBookingFor(fd);
    await booking.markCompleted(b.id);
    revalidateBooking(b.id);
    return "Marked as completed";
  });
}

export async function cancelBookingAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { b, viewer } = await loadBookingFor(fd, true);
    const reason = s(fd, "reason");
    if (!reason) throw new Error("Add a short reason; the patient will see it");
    // Doctors always refund. Only the admin can cancel without a refund (e.g. patient no-show).
    const refund = viewer.kind === "doctor" ? true : fd.get("refund") === "on";
    try {
      await booking.cancelBooking(b.id, reason, refund);
    } finally {
      revalidateBooking(b.id);
    }
    return refund && b.razorpay_payment_id ? "Cancelled and refunded" : "Cancelled";
  });
}

export async function releasePayoutAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    await booking.releasePayout(s(fd, "booking_id"));
    revalidateBooking(s(fd, "booking_id"));
    return "Doctor's share released";
  });
}

export async function retrySetupAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const id = s(fd, "booking_id");
    const b = must(await db().from("bookings").select("razorpay_payment_id, refund_status").eq("id", id).single());
    if (b.refund_status === "failed") {
      await booking.refundBooking(id);
      revalidateBooking(id);
      return "Refund done";
    }
    if (b.razorpay_payment_id) await booking.runPostPaymentSteps(id);
    else await booking.ensureMeeting(id);
    revalidateBooking(id);
    const after = must(await db().from("bookings").select("meet_link, payout_status").eq("id", id).single());
    return after.meet_link ? `Done. Payout: ${after.payout_status}` : "Meet link still missing. Check that Google is connected and the doctor has a calendar.";
  });
}

export async function recordPayoutAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const v = await requireAdmin();
    const ids = s(fd, "booking_ids").split(",").map((x) => x.trim()).filter(Boolean);
    const method = s(fd, "method") || "bank";
    if (!["upi", "bank", "cash", "other"].includes(method)) throw new Error("Pick how you paid");
    const paidOn = s(fd, "paid_on");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn)) throw new Error("Pick the date you paid");
    const p = await recordPayout({
      doctorId: s(fd, "doctor_id"),
      bookingIds: ids,
      method,
      reference: s(fd, "reference"),
      paidOn,
      note: s(fd, "note"),
    });
    track("Payout Recorded", v.userId, { doctor_id: s(fd, "doctor_id"), amount: p.amount_paise / 100, consultations: p.booking_count, method });
    revalidatePath("/admin/payouts");
    revalidatePath("/admin");
    revalidatePath("/doctor");
    return `Recorded ${formatINR(p.amount_paise)} for ${p.booking_count} consultation${p.booking_count === 1 ? "" : "s"}`;
  });
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export async function disconnectGoogleAction(_: ActionResult): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    await gcal.disconnectGoogle();
    revalidatePath("/admin/settings");
    return "Google disconnected";
  });
}

// ---------------------------------------------------------------------------
// Clinic staff (doctor or admin) and admin team members (main admin only)
// ---------------------------------------------------------------------------

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** True when the login is clinic staff or an admin team member. */
async function isTeamLogin(userId: string) {
  const [staff, member] = await Promise.all([
    db().from("doctor_users").select("user_id").eq("user_id", userId).eq("role", "staff").maybeSingle(),
    db().from("admin_users").select("user_id").eq("user_id", userId).maybeSingle(),
  ]);
  return Boolean(must(staff) || must(member));
}

/**
 * Creates a login for a staff or team member. With a temporary password, no email is
 * sent and they change it on first sign-in. Without one, they get an email with a link
 * to set their own password. An existing login is reused only if it isn't linked to
 * anything yet and the caller is an admin, so a doctor can never take over someone
 * else's account by "adding" their email.
 */
async function createTeamLogin(email: string, password: string, byAdmin: boolean): Promise<{ userId: string; emailed: boolean }> {
  if (!EMAIL_RE.test(email)) throw new Error("Enter a valid email");
  if (password && password.length < 8) throw new Error("Use at least 8 characters for the temporary password");
  if (env.adminEmails().includes(email)) throw new Error("That email is a main admin");
  const meta = { must_change_password: true };
  const redirectTo = `${env.appUrl()}/auth/callback?next=/auth/set-password`;
  const existing = await findAuthUserId(email);
  if (existing) {
    const [doc, member] = await Promise.all([
      db().from("doctor_users").select("user_id").eq("user_id", existing).maybeSingle(),
      db().from("admin_users").select("user_id").eq("user_id", existing).maybeSingle(),
    ]);
    if (must(doc) || must(member)) throw new Error("This email already has a Book My Consult login. Use a different email.");
    if (!byAdmin) throw new Error("This email already has an account. Ask the Book My Consult admin to add this person.");
    if (password) {
      const r = await db().auth.admin.updateUserById(existing, { password, email_confirm: true, user_metadata: meta });
      if (r.error) throw new Error(r.error.message);
      return { userId: existing, emailed: false };
    }
    const r = await db().auth.resetPasswordForEmail(email, { redirectTo });
    if (r.error) throw new Error(`Couldn't send the email: ${r.error.message}`);
    return { userId: existing, emailed: true };
  }
  if (password) {
    const r = await db().auth.admin.createUser({ email, password, email_confirm: true, user_metadata: meta });
    if (r.error) throw new Error(r.error.message);
    return { userId: r.data.user.id, emailed: false };
  }
  const r = await db().auth.admin.inviteUserByEmail(email, { redirectTo });
  if (r.error || !r.data.user) throw new Error(`Couldn't send the invite email: ${r.error?.message ?? "unknown error"}`);
  return { userId: r.data.user.id, emailed: true };
}

function addedMessage(name: string, email: string, emailed: boolean) {
  return emailed
    ? `Invite sent to ${email}. ${name} sets their own password from the link in the email.`
    : `${name} can now sign in at ${env.appUrl()}/login with ${email} and the temporary password, then choose their own.`;
}

/** Removes the login completely, so it can't sign in again or be re-used by accident. */
async function deleteLogin(userId: string) {
  const r = await db().auth.admin.deleteUser(userId);
  if (r.error && !/not.?found/i.test(r.error.message)) throw new Error(r.error.message);
}

export async function addStaff(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const doctorId = s(fd, "doctor_id");
    const v = await assertCanManageStaff(doctorId);
    const name = s(fd, "full_name");
    const email = s(fd, "email").toLowerCase();
    if (!name) throw new Error("Add the staff member's name");
    const { userId, emailed } = await createTeamLogin(email, String(fd.get("temp_password") ?? "").trim(), v.kind === "admin");
    must(await db().from("doctor_users").insert({ user_id: userId, doctor_id: doctorId, role: "staff", full_name: name, email, added_by: v.userId }));
    trackUserCreated(userId, "staff", doctorId);
    revalidatePath("/doctor/staff");
    revalidatePath(`/admin/doctors/${doctorId}`);
    return addedMessage(name, email, emailed);
  });
}

export async function removeStaff(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const doctorId = s(fd, "doctor_id");
    await assertCanManageStaff(doctorId);
    const userId = s(fd, "user_id");
    // Only staff rows: the doctor's own login can never be removed from here.
    const row = must(await db().from("doctor_users").select("user_id, full_name").eq("user_id", userId).eq("doctor_id", doctorId).eq("role", "staff").maybeSingle());
    if (!row) throw new Error("Staff member not found");
    must(await db().from("doctor_users").delete().eq("user_id", userId).eq("role", "staff"));
    await deleteLogin(userId);
    revalidatePath("/doctor/staff");
    revalidatePath(`/admin/doctors/${doctorId}`);
    return `${row.full_name || "Staff member"} removed`;
  });
}

export async function addAdminMember(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const v = await requireAdminOwner();
    const name = s(fd, "full_name");
    const email = s(fd, "email").toLowerCase();
    if (!name) throw new Error("Add the member's name");
    const { userId, emailed } = await createTeamLogin(email, String(fd.get("temp_password") ?? "").trim(), true);
    must(await db().from("admin_users").insert({ user_id: userId, email, full_name: name, added_by: v.userId }));
    trackUserCreated(userId, "admin");
    revalidatePath("/admin/team");
    return addedMessage(name, email, emailed);
  });
}

export async function removeAdminMember(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const v = await requireAdminOwner();
    const userId = s(fd, "user_id");
    if (userId === v.userId) throw new Error("You can't remove yourself");
    const row = must(await db().from("admin_users").select("user_id, full_name").eq("user_id", userId).maybeSingle());
    if (!row) throw new Error("Member not found");
    must(await db().from("admin_users").delete().eq("user_id", userId));
    await deleteLogin(userId);
    revalidatePath("/admin/team");
    return `${row.full_name || "Member"} removed`;
  });
}
