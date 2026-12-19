import "server-only";
import { redirect } from "next/navigation";
import { authClient } from "@/lib/supabase/server";
import { db } from "@/lib/supabase/admin";
import { env } from "@/lib/env";

export type Viewer =
  /** isOwner: listed in ADMIN_EMAILS. Team members added in the app have full access but can't manage the team. */
  | { kind: "admin"; userId: string; email: string; isOwner: boolean; mustChangePassword: boolean }
  /** role "staff": clinic staff. They see consultations and patients, but no money, notes or settings. */
  | { kind: "doctor"; userId: string; email: string; doctorId: string; role: "owner" | "staff"; canSelfManage: boolean; mustChangePassword: boolean }
  | { kind: "none"; userId: string; email: string };

export async function getViewer(): Promise<Viewer | null> {
  const supabase = await authClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user?.email) return null;
  const email = user.email.toLowerCase();
  const mustChangePassword = user.user_metadata?.must_change_password === true;
  if (env.adminEmails().includes(email)) return { kind: "admin", userId: user.id, email, isOwner: true, mustChangePassword: false };

  const [{ data: member }, { data: link }] = await Promise.all([
    db().from("admin_users").select("user_id").eq("user_id", user.id).maybeSingle(),
    db().from("doctor_users").select("doctor_id, role, doctors(can_self_manage, is_active, deactivated_at)").eq("user_id", user.id).maybeSingle(),
  ]);
  if (member) return { kind: "admin", userId: user.id, email, isOwner: false, mustChangePassword };

  const doc = (link as { doctor_id: string; role: "owner" | "staff"; doctors: { can_self_manage: boolean; is_active: boolean; deactivated_at: string | null } | null } | null);
  // A deactivated doctor and their staff can no longer sign in.
  if (doc?.doctors && !doc.doctors.deactivated_at) {
    const role = doc.role === "staff" ? "staff" : "owner";
    return {
      kind: "doctor",
      userId: user.id,
      email,
      doctorId: doc.doctor_id,
      role,
      canSelfManage: role === "owner" && doc.doctors.can_self_manage,
      mustChangePassword,
    };
  }
  return { kind: "none", userId: user.id, email };
}

export async function requireAdmin() {
  const v = await getViewer();
  if (!v) redirect("/login?next=/admin");
  if (v.kind !== "admin") redirect(v.kind === "doctor" ? "/doctor" : "/login?error=not-allowed");
  if (v.mustChangePassword) redirect("/auth/set-password?first=1");
  return v;
}

/** Only the main admins (ADMIN_EMAILS) can add or remove admin team members. */
export async function requireAdminOwner() {
  const v = await requireAdmin();
  if (!v.isOwner) throw new Error("Only the main admin can manage the admin team");
  return v;
}

/** The doctor themself (not their staff). */
export async function requireDoctorOwner() {
  const v = await requireDoctor();
  if (v.role !== "owner") redirect("/doctor");
  return v;
}

export async function requireDoctor() {
  const v = await getViewer();
  if (!v) redirect("/login?next=/doctor");
  if (v.kind === "admin") redirect("/admin");
  if (v.kind !== "doctor") redirect("/login?error=not-allowed");
  if (v.mustChangePassword) redirect("/auth/set-password?first=1");
  return v;
}

/**
 * Who may change a doctor's pricing, availability and time off:
 * the platform admin always; the doctor only when "can self-manage" is on.
 */
export async function assertCanManageDoctor(doctorId: string) {
  const v = await getViewer();
  if (v?.kind === "admin") return v;
  if (v?.kind === "doctor" && v.doctorId === doctorId && v.canSelfManage) return v;
  throw new Error("Not allowed");
}

/** Admin, or the doctor (or their staff) the booking belongs to. */
export async function assertCanSeeBooking(doctorId: string) {
  const v = await getViewer();
  if (v?.kind === "admin") return v;
  if (v?.kind === "doctor" && v.doctorId === doctorId) return v;
  throw new Error("Not allowed");
}

/** Admin, or the doctor themself: clinical notes, cancellations and refunds. Not clinic staff. */
export async function assertCanActOnBooking(doctorId: string) {
  const v = await assertCanSeeBooking(doctorId);
  if (v.kind === "doctor" && v.role !== "owner") throw new Error("Only the doctor can do this");
  return v;
}

/** Who may add or remove a doctor's clinic staff: any admin, or the doctor themself. */
export async function assertCanManageStaff(doctorId: string) {
  const v = await getViewer();
  if (v?.kind === "admin") return v;
  if (v?.kind === "doctor" && v.doctorId === doctorId && v.role === "owner") return v;
  throw new Error("Only the doctor or the admin can manage clinic staff");
}
