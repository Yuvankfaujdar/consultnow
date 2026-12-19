import { db, must } from "@/lib/supabase/admin";
import { addStaff, removeStaff } from "@/app/actions";
import { AddMemberForm, MemberRow } from "@/components/team";
import { Icon } from "@/components/icons";

const CAN = [
  "See today's and past consultations",
  "Patient name, age, phone, email and reason",
  "Open the Meet link to help a patient join",
  "Mark a consultation completed",
];
const CANT = [
  "Fees, earnings or payouts",
  "Clinical notes and prescriptions",
  "Cancel or refund a consultation",
  "Change pricing, hours or profile",
  "Add or remove anyone, or remove the doctor",
];

/** Clinic staff for one doctor. Used by the doctor (Staff page) and the admin (doctor page). */
export async function StaffManager({
  doctorId,
  doctorName,
  doctorEmail,
  viewerIsDoctor,
}: {
  doctorId: string;
  doctorName: string;
  doctorEmail: string;
  viewerIsDoctor?: boolean;
}) {
  const rows = must(
    await db().from("doctor_users").select("user_id, full_name, email, created_at").eq("doctor_id", doctorId).eq("role", "staff").order("created_at"),
  );
  const hidden = { doctor_id: doctorId };
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(280px,2fr)]">
      <div className="min-w-0 space-y-5">
        <section className="rounded-card bg-white px-6 py-2">
          <ul>
            <MemberRow m={{ user_id: "doctor", full_name: doctorName, email: doctorEmail }} canRemove={false} tag={viewerIsDoctor ? "You · doctor" : "Doctor"} />
            {rows.map((m) => (
              <MemberRow key={m.user_id} m={m} action={removeStaff} hidden={hidden} canRemove />
            ))}
          </ul>
          {rows.length === 0 && <p className="pb-4 text-sm text-slate-500">No staff added yet.</p>}
        </section>
        <section className="rounded-card bg-white p-6">
          <h2 className="text-lg font-semibold">Add a staff member</h2>
          <p className="mb-5 mt-1 text-sm text-slate-500">
            We email them a link to set their own password. Or set a temporary password and share it with them yourself.
          </p>
          <AddMemberForm action={addStaff} hidden={hidden} submitLabel="Add staff member" hint="No email is sent. Share this password with them. They choose their own when they first sign in." />
        </section>
      </div>
      <aside className="space-y-5 rounded-card bg-white p-6">
        <div>
          <div className="mb-3 text-[15px] font-semibold">Staff can</div>
          <ul className="space-y-2.5">
            {CAN.map((t) => (
              <li key={t} className="flex gap-2.5 text-sm leading-snug"><Icon.check size={16} className="mt-0.5 shrink-0 text-brand-600" />{t}</li>
            ))}
          </ul>
        </div>
        <div className="border-t border-line pt-5">
          <div className="mb-3 text-[15px] font-semibold">Staff can&apos;t see or do</div>
          <ul className="space-y-2.5">
            {CANT.map((t) => (
              <li key={t} className="flex gap-2.5 text-sm leading-snug"><Icon.cross size={16} className="mt-0.5 shrink-0 text-slate-400" />{t}</li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
