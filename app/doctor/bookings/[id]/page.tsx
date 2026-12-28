import Link from "next/link";
import { notFound } from "next/navigation";
import { requireDoctor } from "@/lib/auth";
import { db, must } from "@/lib/supabase/admin";
import { bookingPhotoLinks } from "@/lib/photos";
import { currentPrescriptions } from "@/lib/prescriptions";
import { BookingDetail } from "@/components/bookings";
import { PageHeader } from "@/components/ui";
import type { Booking, Doctor, Patient } from "@/lib/types";

export default async function DoctorBooking({ params }: { params: Promise<{ id: string }> }) {
  const v = await requireDoctor();
  const { id } = await params;
  const b = must(await db().from("bookings").select("*").eq("id", id).eq("doctor_id", v.doctorId).maybeSingle()) as Booking | null;
  if (!b) notFound();
  const isStaff = v.role === "staff";
  const [doctor, patient, photos, rx] = await Promise.all([
    db().from("doctors").select("*").eq("id", b.doctor_id).single(),
    db().from("patients").select("*").eq("id", b.patient_id).single(),
    isStaff ? [] : bookingPhotoLinks(b),
    isStaff ? null : currentPrescriptions(b.id),
  ]);
  return (
    <>
      <Link href="/doctor" className="mb-3 inline-flex text-sm font-semibold text-brand-600">← Back</Link>
      <PageHeader title={b.patient_name} sub={b.type_name} />
      <BookingDetail b={b} doctor={must(doctor) as Doctor} patient={must(patient) as Patient} viewer={isStaff ? "staff" : "doctor"} photos={photos} rx={rx && { draft: Boolean(rx.draft), sent: rx.sent }} />
    </>
  );
}
