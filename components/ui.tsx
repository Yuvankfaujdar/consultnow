import Link from "next/link";
import type { BookingStatus, PayoutStatus } from "@/lib/types";

export function PageHeader({ title, sub, action }: { title: string; sub?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {sub && <p className="mt-1 text-sm text-slate-500">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function Section({ title, sub, children, id }: { title: string; sub?: string; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="card scroll-mt-6">
      <h2 className="text-base font-semibold">{title}</h2>
      {sub && <p className="mt-0.5 text-sm text-slate-500">{sub}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

const tone: Record<string, string> = {
  green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  red: "bg-red-50 text-red-700 ring-red-200",
  slate: "bg-slate-100 text-slate-600 ring-slate-200",
  blue: "bg-sky-50 text-sky-700 ring-sky-200",
};

export function Badge({ children, color = "slate" }: { children: React.ReactNode; color?: keyof typeof tone }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${tone[color]}`}>
      {children}
    </span>
  );
}

const statusMap: Record<BookingStatus, [string, keyof typeof tone]> = {
  pending_payment: ["Awaiting payment", "amber"],
  confirmed: ["Confirmed", "green"],
  completed: ["Completed", "blue"],
  cancelled: ["Cancelled", "red"],
  expired: ["Expired", "slate"],
};
export function StatusBadge({ status }: { status: BookingStatus }) {
  const [label, color] = statusMap[status];
  return <Badge color={color}>{label}</Badge>;
}

const payoutMap: Record<PayoutStatus, [string, keyof typeof tone]> = {
  none: ["—", "slate"],
  processing: ["Processing", "amber"],
  on_hold: ["On hold", "amber"],
  released: ["Released", "green"],
  reversed: ["Reversed", "red"],
  failed: ["Failed", "red"],
  manual: ["Pay manually", "amber"],
};
export function PayoutBadge({ status }: { status: PayoutStatus }) {
  const [label, color] = payoutMap[status];
  return <Badge color={color}>{label}</Badge>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{children}</div>;
}

export function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900">
      {children}
    </Link>
  );
}
