import Link from "next/link";
import { notFound } from "next/navigation";
import { requireDoctor } from "@/lib/auth";
import { db, must } from "@/lib/supabase/admin";
import { BookingDetail } from "@/components/bookings";
import { PageHeader } from "@/components/ui";
import type { Booking, Doctor, Patient } from "@/lib/types";

export default async function DoctorBooking({ params }: { params: Promise<{ id: string }> }) {
  const v = await requireDoctor();
  const { id } = await params;
  const b = must(await db().from("bookings").select("*").eq("id", id).eq("doctor_id", v.doctorId).maybeSingle()) as Booking | null;
  if (!b) notFound();
  const [doctor, patient] = await Promise.all([
    db().from("doctors").select("*").eq("id", b.doctor_id).single(),
    db().from("patients").select("*").eq("id", b.patient_id).single(),
  ]);
  return (
    <>
      <PageHeader title={b.patient_name} sub={b.type_name} action={<Link href="/doctor" className="btn-secondary">← Back</Link>} />
      <BookingDetail b={b} doctor={must(doctor) as Doctor} patient={must(patient) as Patient} viewer={v.role === "staff" ? "staff" : "doctor"} />
    </>
  );
}
