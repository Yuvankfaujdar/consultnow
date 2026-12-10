import "server-only";
import { redirect } from "next/navigation";
import { authClient } from "@/lib/supabase/server";
import { db } from "@/lib/supabase/admin";
import { env } from "@/lib/env";

export type Viewer =
  | { kind: "admin"; userId: string; email: string }
  | { kind: "doctor"; userId: string; email: string; doctorId: string; canSelfManage: boolean; mustChangePassword: boolean }
  | { kind: "none"; userId: string; email: string };

export async function getViewer(): Promise<Viewer | null> {
  const supabase = await authClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user?.email) return null;
  const email = user.email.toLowerCase();
  if (env.adminEmails().includes(email)) return { kind: "admin", userId: user.id, email };

  const { data: link } = await db()
    .from("doctor_users")
    .select("doctor_id, doctors(can_self_manage, is_active)")
    .eq("user_id", user.id)
    .maybeSingle();
  const doc = (link as { doctor_id: string; doctors: { can_self_manage: boolean; is_active: boolean } | null } | null);
  if (doc?.doctors) {
    return {
      kind: "doctor",
      userId: user.id,
      email,
      doctorId: doc.doctor_id,
      canSelfManage: doc.doctors.can_self_manage,
      mustChangePassword: user.user_metadata?.must_change_password === true,
    };
  }
  return { kind: "none", userId: user.id, email };
}

export async function requireAdmin() {
  const v = await getViewer();
  if (!v) redirect("/login?next=/admin");
  if (v.kind !== "admin") redirect(v.kind === "doctor" ? "/doctor" : "/login?error=not-allowed");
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

/** Admin, or the doctor the booking belongs to. */
export async function assertCanSeeBooking(doctorId: string) {
  const v = await getViewer();
  if (v?.kind === "admin") return v;
  if (v?.kind === "doctor" && v.doctorId === doctorId) return v;
  throw new Error("Not allowed");
}
