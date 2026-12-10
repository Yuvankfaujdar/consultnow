import { requireAdmin } from "@/lib/auth";
import { db, must } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { addAdminMember, removeAdminMember } from "@/app/actions";
import { AddMemberForm, MemberRow } from "@/components/team";
import { Empty, PageHeader, Section } from "@/components/ui";

export default async function AdminTeam() {
  const v = await requireAdmin();
  const members = must(await db().from("admin_users").select("user_id, full_name, email, created_at").order("created_at"));
  const owners = env.adminEmails();
  return (
    <>
      <PageHeader title="Team" sub="People who run ConsultNow with you. Members get full admin access." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Admins">
          <ul className="divide-y divide-slate-100">
            {owners.map((email) => (
              <MemberRow key={email} m={{ user_id: email, full_name: "Main admin", email }} canRemove={false} tag="Can't be removed" />
            ))}
            {members.map((m) => (
              <MemberRow
                key={m.user_id}
                m={m}
                action={removeAdminMember}
                canRemove={v.isOwner && m.user_id !== v.userId}
                tag="Member"
              />
            ))}
          </ul>
          {members.length === 0 && <div className="mt-3"><Empty>No team members yet.</Empty></div>}
          <p className="hint mt-3">
            Members can do everything in the admin panel except add or remove admins. Nobody can remove a main admin from here.
          </p>
        </Section>
        {v.isOwner ? (
          <Section title="Add a team member" sub="No email is sent. Share the email and temporary password with them yourself.">
            <AddMemberForm action={addAdminMember} submitLabel="Add member" hint="They sign in with this once and then choose their own password." />
          </Section>
        ) : (
          <Section title="Add a team member">
            <p className="text-sm text-slate-500">Only a main admin can add or remove team members.</p>
          </Section>
        )}
      </div>
    </>
  );
}
