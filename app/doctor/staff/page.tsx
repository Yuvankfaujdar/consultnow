import { requireDoctorOwner } from "@/lib/auth";
import { db, must } from "@/lib/supabase/admin";
import { StaffManager } from "@/components/StaffManager";
import { PageHeader } from "@/components/ui";

export default async function DoctorStaff() {
  const v = await requireDoctorOwner();
  const doctor = must(await db().from("doctors").select("full_name, email").eq("id", v.doctorId).single());
  return (
    <>
      <PageHeader title="Staff" sub="Give your receptionist or assistant their own login. They help run the day, without seeing money or notes." />
      <StaffManager doctorId={v.doctorId} doctorName={doctor.full_name} doctorEmail={doctor.email} viewerIsDoctor />
    </>
  );
}
