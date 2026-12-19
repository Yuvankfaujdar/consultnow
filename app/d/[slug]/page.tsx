import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db, must } from "@/lib/supabase/admin";
import { PUBLIC_DOCTOR_FIELDS, type PublicDoctor } from "@/lib/types";
import type { ConsultationType } from "@/lib/pricing";
import { DoctorPageView } from "@/components/DoctorPageView";

export const dynamic = "force-dynamic";

async function load(slug: string) {
  const doctor = must(
    await db().from("doctors").select(PUBLIC_DOCTOR_FIELDS).eq("slug", slug).eq("is_active", true).is("deactivated_at", null).maybeSingle(),
  ) as PublicDoctor | null;
  if (!doctor) return null;
  const types = must(
    await db()
      .from("consultation_types")
      .select("id, doctor_id, name, description, pricing_mode, duration_minutes, price_paise, per_minute_paise, min_minutes, max_minutes, minute_step, is_active, sort_order")
      .eq("doctor_id", doctor.id)
      .eq("is_active", true)
      .order("sort_order")
      .order("created_at"),
  ) as ConsultationType[];
  return { doctor, types };
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const data = await load((await params).slug);
  if (!data) return { title: "Doctor not found" };
  return {
    title: `Book an online consultation with ${data.doctor.full_name}`,
    description: [data.doctor.specialization, data.doctor.qualifications].filter(Boolean).join(" · "),
  };
}

export default async function DoctorPublicPage({ params }: { params: Promise<{ slug: string }> }) {
  const data = await load((await params).slug);
  if (!data) notFound();
  return <DoctorPageView data={data} />;
}
