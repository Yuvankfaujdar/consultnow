import { db, must } from "@/lib/supabase/admin";
import { addStaff, removeStaff } from "@/app/actions";
import { AddMemberForm, MemberRow } from "@/components/team";
import { Empty, Section } from "@/components/ui";

/** Clinic staff for one doctor. Used by the doctor (Staff page) and the admin (doctor page). */
export async function StaffManager({ doctorId, doctorName }: { doctorId: string; doctorName: string }) {
  const rows = must(
    await db().from("doctor_users").select("user_id, full_name, email, created_at").eq("doctor_id", doctorId).eq("role", "staff").order("created_at"),
  );
  const hidden = { doctor_id: doctorId };
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Section
        title="Clinic staff"
        sub={`People who help ${doctorName} run consultations. They see consultations and patient contact details only.`}
      >
        {rows.length === 0 ? (
          <Empty>No staff added yet.</Empty>
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map((m) => (
              <MemberRow key={m.user_id} m={m} action={removeStaff} hidden={hidden} canRemove />
            ))}
          </ul>
        )}
        <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
          <p className="font-medium text-slate-800">Staff can</p>
          <p>See upcoming and past consultations: patient name, age, phone, email, reason, time, type and the Meet link. Mark a consultation completed.</p>
          <p className="mt-2 font-medium text-slate-800">Staff can&apos;t</p>
          <p>See fees, earnings or payouts; read or write clinical notes; cancel or refund; change pricing, hours or profile; add or remove anyone, or remove the doctor.</p>
        </div>
      </Section>
      <Section title="Add a staff member" sub="No email is sent. Share the email and temporary password with them yourself.">
        <AddMemberForm
          action={addStaff}
          hidden={hidden}
          submitLabel="Add staff member"
          hint="They sign in with this once and then choose their own password."
        />
      </Section>
    </div>
  );
}
