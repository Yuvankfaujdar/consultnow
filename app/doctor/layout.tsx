import { requireDoctor } from "@/lib/auth";
import { Shell } from "@/components/Shell";

export const dynamic = "force-dynamic";

export default async function DoctorLayout({ children }: { children: React.ReactNode }) {
  const v = await requireDoctor();
  const links = [{ href: "/doctor", label: "Consultations" }];
  if (v.canSelfManage) links.push({ href: "/doctor/settings", label: "Pricing & hours" });
  return <Shell area="Doctor" email={v.email} links={links}>{children}</Shell>;
}
