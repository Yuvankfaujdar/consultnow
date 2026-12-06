import "server-only";
import { db, must } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import type { Booking, Doctor, DoctorPayout } from "@/lib/types";

export type OwedBooking = Pick<
  Booking,
  "id" | "doctor_id" | "starts_at" | "ends_at" | "patient_name" | "type_name" | "amount_paise" | "doctor_share_paise" | "status"
>;

export type DoctorDues = {
  doctor: Pick<
    Doctor,
    "id" | "full_name" | "email" | "phone" | "payout_upi_id" | "bank_account_name" | "bank_account_number" | "bank_ifsc"
  >;
  due: OwedBooking[];
  duePaise: number;
  upcomingPaise: number; // earned, but still inside the waiting period or not yet held
};

/**
 * What each doctor is owed under manual payouts. A consultation becomes payable
 * PAYOUT_HOLD_HOURS after it ends (time to handle complaints or refunds).
 */
export async function doctorDues(doctorId?: string): Promise<DoctorDues[]> {
  let q = db()
    .from("bookings")
    .select("id, doctor_id, starts_at, ends_at, patient_name, type_name, amount_paise, doctor_share_paise, status")
    .eq("payout_status", "manual")
    .is("payout_id", null)
    .eq("refund_status", "none")
    .in("status", ["confirmed", "completed", "cancelled"])
    .gt("doctor_share_paise", 0)
    .order("starts_at");
  if (doctorId) q = q.eq("doctor_id", doctorId);
  const rows = must(await q) as OwedBooking[];
  if (!rows.length) return [];

  const ids = [...new Set(rows.map((r) => r.doctor_id))];
  const doctors = must(
    await db()
      .from("doctors")
      .select("id, full_name, email, phone, payout_upi_id, bank_account_name, bank_account_number, bank_ifsc")
      .in("id", ids),
  ) as DoctorDues["doctor"][];

  const cutoff = Date.now() - env.payoutHoldHours() * 3600_000;
  return doctors
    .map((doctor) => {
      const mine = rows.filter((r) => r.doctor_id === doctor.id);
      const due = mine.filter((r) => new Date(r.ends_at).getTime() <= cutoff);
      const later = mine.filter((r) => new Date(r.ends_at).getTime() > cutoff);
      return {
        doctor,
        due,
        duePaise: due.reduce((a, r) => a + r.doctor_share_paise, 0),
        upcomingPaise: later.reduce((a, r) => a + r.doctor_share_paise, 0),
      };
    })
    .sort((a, b) => b.duePaise - a.duePaise);
}

export async function payoutHistory(doctorId?: string, limit = 50) {
  let q = db()
    .from("doctor_payouts")
    .select("*, doctors(full_name)")
    .order("paid_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit);
  if (doctorId) q = q.eq("doctor_id", doctorId);
  return must(await q) as (DoctorPayout & { doctors: { full_name: string } | null })[];
}

export async function recordPayout(input: {
  doctorId: string;
  bookingIds: string[];
  method: string;
  reference: string;
  paidOn: string;
  note: string;
}) {
  const { data, error } = await db().rpc("record_manual_payout", {
    p_doctor_id: input.doctorId,
    p_booking_ids: input.bookingIds,
    p_method: input.method,
    p_reference: input.reference,
    p_paid_on: input.paidOn,
    p_note: input.note,
  });
  if (error) throw new Error(error.message);
  return data as DoctorPayout;
}

/** Masks all but the last 4 digits of an account number. */
export function maskAccount(n: string | null) {
  if (!n) return null;
  const d = n.replace(/\s/g, "");
  return d.length <= 4 ? d : `•••• ${d.slice(-4)}`;
}
