"use server";

import { revalidatePath } from "next/cache";
import { formatInTimeZone } from "date-fns-tz";
import { requireDoctor } from "@/lib/auth";
import { db, must } from "@/lib/supabase/admin";
import { availableSlots, BusinessError, createStaffBooking, findPatientByPhone } from "@/lib/booking";
import { track, trackBooking } from "@/lib/analytics";
import type { ConsultationType } from "@/lib/pricing";
import type { Doctor, VisitStatus } from "@/lib/types";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

async function safe<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    const msg = e instanceof BusinessError ? e.message : (e as { issues?: { message: string }[] }).issues?.[0]?.message ?? (e as Error).message;
    return { ok: false, error: msg || "Something went wrong" };
  }
}

export async function lookupPatient(phone: string) {
  const v = await requireDoctor();
  return safe(async () => {
    const r = await findPatientByPhone(v.doctorId, phone);
    if (!r) return null;
    const tz = must(await db().from("doctors").select("timezone").eq("id", v.doctorId).single()).timezone as string;
    return {
      fullName: r.patient.full_name,
      email: r.patient.email,
      age: r.patient.age,
      gender: r.patient.gender,
      last: r.last ? `${formatInTimeZone(new Date(r.last.starts_at), tz, "d MMM")}${r.last.reason ? `, ${r.last.reason}` : ""}` : null,
    };
  });
}

export async function staffSlots(typeId: string, date: string) {
  const v = await requireDoctor();
  return safe(async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new BusinessError("Invalid date");
    const doctor = must(await db().from("doctors").select("*").eq("id", v.doctorId).single()) as Doctor;
    const type = must(await db().from("consultation_types").select("*").eq("id", typeId).eq("doctor_id", v.doctorId).single()) as ConsultationType;
    return (await availableSlots(doctor, type, date, undefined, { forStaff: true })).map((s) => s.toISOString());
  });
}

export async function addToQueue(payload: unknown) {
  const v = await requireDoctor();
  return safe(async () => {
    const { booking, payUrl } = await createStaffBooking(v.doctorId, payload, v.userId);
    track("Visit Added", v.userId, { doctor_id: v.doctorId, mode: booking.mode, payment: booking.payment_method, walk_in: booking.queue_only });
    revalidatePath("/doctor/queue");
    revalidatePath("/doctor");
    return { token: booking.queue_token, payUrl, meet: booking.meet_link, date: booking.queue_date };
  });
}

const NEXT: Record<string, VisitStatus[]> = {
  booked: ["waiting", "with_doctor", "no_show"],
  waiting: ["with_doctor", "no_show", "booked"],
  with_doctor: ["done", "waiting"],
  done: ["with_doctor"],
  no_show: ["waiting", "booked"],
};

export async function setVisitStatus(id: string, to: VisitStatus) {
  const v = await requireDoctor();
  return safe(async () => {
    const b = must(
      await db().from("bookings").select("id, status, visit_status, queue_date").eq("id", id).eq("doctor_id", v.doctorId).maybeSingle(),
    ) as { id: string; status: string; visit_status: VisitStatus; queue_date: string | null } | null;
    if (!b) throw new BusinessError("Visit not found");
    if (!["confirmed", "completed"].includes(b.status)) throw new BusinessError("This visit isn't confirmed yet (payment pending)");
    if (!NEXT[b.visit_status]?.includes(to)) throw new BusinessError("Reload the page: this visit just changed");
    if (to === "with_doctor") {
      // One patient with the doctor at a time: whoever was in is done.
      let q = db().from("bookings").update({ visit_status: "done" }).eq("doctor_id", v.doctorId).eq("visit_status", "with_doctor").neq("id", id);
      if (b.queue_date) q = q.eq("queue_date", b.queue_date);
      for (const x of must(await q.select("id, status"))) if (x.status === "confirmed") trackBooking("Consultation Completed", x.id);
    }
    const moved = must(
      await db()
        .from("bookings")
        .update({ visit_status: to, ...(to === "done" && b.status === "confirmed" ? { status: "completed" } : {}) })
        .eq("id", id)
        .eq("visit_status", b.visit_status)
        .select("id"),
    );
    if (moved.length) {
      track("Visit Status Changed", v.userId, { doctor_id: v.doctorId, status: to });
      if (to === "done" && b.status === "confirmed") trackBooking("Consultation Completed", id);
    }
    revalidatePath("/doctor/queue");
    return true;
  });
}

export async function markDeskPaid(id: string) {
  const v = await requireDoctor();
  return safe(async () => {
    const paid = must(
      await db()
        .from("bookings")
        .update({ desk_paid_at: new Date().toISOString() })
        .eq("id", id)
        .eq("doctor_id", v.doctorId)
        .eq("payment_method", "desk")
        .is("desk_paid_at", null)
        .select("id"),
    );
    if (paid.length) track("Desk Payment Recorded", v.userId, { doctor_id: v.doctorId });
    revalidatePath("/doctor/queue");
    return true;
  });
}
