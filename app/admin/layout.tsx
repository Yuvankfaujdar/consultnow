import { requireAdmin } from "@/lib/auth";
import { Shell } from "@/components/Shell";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const v = await requireAdmin();
  return (
    <Shell
      area="Admin"
      email={v.email}
      links={[
        { href: "/admin", label: "Overview" },
        { href: "/admin/doctors", label: "Doctors" },
        { href: "/admin/bookings", label: "Consultations" },
        { href: "/admin/payouts", label: "Payouts" },
        { href: "/admin/team", label: "Team" },
        { href: "/admin/settings", label: "Settings" },
      ]}
    >
      {children}
    </Shell>
  );
}
