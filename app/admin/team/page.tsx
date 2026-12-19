import { requireAdmin } from "@/lib/auth";
import { db, must } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { addAdminMember, removeAdminMember } from "@/app/actions";
import { AddMemberForm, MemberRow } from "@/components/team";
import { PageHeader } from "@/components/ui";

export default async function AdminTeam() {
  const v = await requireAdmin();
  const members = must(await db().from("admin_users").select("user_id, full_name, email, created_at").order("created_at"));
  const owners = env.adminEmails();
  return (
    <>
      <PageHeader title="Team" sub="People who run Book My Consult with you. Members get full admin access." />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(300px,2fr)]">
        <section className="rounded-card bg-white px-6 pb-5 pt-2">
          <ul>
            {owners.map((email) => (
              <MemberRow key={email} m={{ user_id: email, full_name: "Main admin", email }} canRemove={false} tag="Main admin · can't be removed" />
            ))}
            {members.map((m) => (
              <MemberRow key={m.user_id} m={m} action={removeAdminMember} canRemove={v.isOwner && m.user_id !== v.userId} tag="Member" />
            ))}
          </ul>
          <p className="mt-3 text-[13px] leading-relaxed text-slate-500">
            Members can do everything in the admin panel except add or remove admins.
          </p>
        </section>
        <section className="rounded-card bg-white p-6">
          <h2 className="text-lg font-semibold">Add a team member</h2>
          {v.isOwner ? (
            <>
              <p className="mb-5 mt-1 text-sm text-slate-500">We email them a link to set their own password, or you can give them a temporary one.</p>
              <AddMemberForm action={addAdminMember} submitLabel="Add member" hint="No email is sent. Share this password with them. They choose their own when they first sign in." />
            </>
          ) : (
            <p className="mt-1 text-sm text-slate-500">Only a main admin can add or remove team members.</p>
          )}
        </section>
      </div>
    </>
  );
}
