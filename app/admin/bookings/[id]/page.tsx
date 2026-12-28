import Link from "next/link";
import { notFound } from "next/navigation";
import { db, must } from "@/lib/supabase/admin";
import { currentPrescriptions } from "@/lib/prescriptions";
import { BookingDetail } from "@/components/bookings";
import { PageHeader } from "@/components/ui";
import type { Booking, Doctor, Patient } from "@/lib/types";

export default async function AdminBooking({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = must(await db().from("bookings").select("*").eq("id", id).maybeSingle()) as Booking | null;
  if (!b) notFound();
  const [doctor, patient, rx] = await Promise.all([
    db().from("doctors").select("*").eq("id", b.doctor_id).single(),
    db().from("patients").select("*").eq("id", b.patient_id).single(),
    currentPrescriptions(b.id),
  ]);
  return (
    <>
      <Link href="/admin/bookings" className="mb-3 inline-flex text-sm font-semibold text-brand-600">← All consultations</Link>
      <PageHeader title={`Consultation with ${b.patient_name}`} sub={`Ref ${b.id.slice(0, 8).toUpperCase()}`} />
      <BookingDetail b={b} doctor={must(doctor) as Doctor} patient={must(patient) as Patient} viewer="admin" rx={{ draft: Boolean(rx.draft), sent: rx.sent }} />
    </>
  );
}
