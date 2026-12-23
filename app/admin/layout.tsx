import { requireAdmin } from "@/lib/auth";
import { IdentifyUser } from "@/components/Track";
import { Shell, type NavItem } from "@/components/Shell";

export const dynamic = "force-dynamic";

const links: NavItem[] = [
  { href: "/admin", label: "Today", icon: "home" },
  { href: "/admin/bookings", label: "Consultations", short: "Bookings", icon: "calendar" },
  { href: "/admin/doctors", label: "Doctors", icon: "person" },
  { href: "/admin/payouts", label: "Payouts", icon: "wallet" },
  { href: "/admin/team", label: "Team", icon: "people" },
  { href: "/admin/settings", label: "Settings", icon: "settings" },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const v = await requireAdmin();
  return (
    <Shell who={v.email} sub={v.isOwner ? "Main admin" : "Admin team"} links={links} home="/admin">
      <IdentifyUser id={v.userId} userType="admin" />
      {children}
    </Shell>
  );
}
