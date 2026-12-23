import { requireDoctor } from "@/lib/auth";
import { db, must } from "@/lib/supabase/admin";
import { IdentifyUser } from "@/components/Track";
import { Shell, type NavItem } from "@/components/Shell";

export const dynamic = "force-dynamic";

export default async function DoctorLayout({ children }: { children: React.ReactNode }) {
  const v = await requireDoctor();
  const [doctor, me] = await Promise.all([
    db().from("doctors").select("full_name").eq("id", v.doctorId).single(),
    db().from("doctor_users").select("full_name").eq("user_id", v.userId).maybeSingle(),
  ]);
  const doctorName = must(doctor).full_name as string;
  const staff = v.role === "staff";

  const links: NavItem[] = [
    { href: "/doctor", label: "Today", icon: "home" },
    { href: "/doctor/queue", label: "Clinic queue", short: "Queue", icon: "people" },
    { href: "/doctor/past", label: "Past consultations", short: "Past", icon: "clock" },
  ];
  if (v.canSelfManage) links.push({ href: "/doctor/settings", label: "Pricing & hours", short: "Hours", icon: "calendar" });
  if (!staff) {
    links.push({ href: "/doctor/earnings", label: "Earnings", icon: "wallet" });
    links.push({ href: "/doctor/staff", label: "Staff", icon: "people" });
  }

  return (
    <Shell
      who={staff ? (must(me)?.full_name as string) || v.email : doctorName}
      sub={staff ? `Staff · ${doctorName}` : v.email}
      links={links}
      home="/doctor"
    >
      <IdentifyUser id={v.userId} userType={staff ? "staff" : "doctor"} doctorId={v.doctorId} />
      {children}
    </Shell>
  );
}
