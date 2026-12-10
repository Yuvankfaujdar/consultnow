import { redirect } from "next/navigation";
import { requireDoctor } from "@/lib/auth";
import { db, must } from "@/lib/supabase/admin";
import { DoctorScheduleManager } from "@/components/manage";
import { PageHeader } from "@/components/ui";
import type { Doctor } from "@/lib/types";

export default async function DoctorSettings() {
  const v = await requireDoctor();
  if (!v.canSelfManage) redirect("/doctor");
  const doctor = must(await db().from("doctors").select("*").eq("id", v.doctorId).single()) as Doctor;
  return (
    <>
      <PageHeader title="Pricing & hours" sub="What patients can book, and when. Changes apply to new bookings only." />
      <DoctorScheduleManager doctor={doctor} />
    </>
  );
}
