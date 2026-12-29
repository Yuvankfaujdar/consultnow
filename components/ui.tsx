import Link from "next/link";
import { photoCountLabel } from "@/lib/photo-limits";
import type { BookingStatus, PayoutStatus } from "@/lib/types";

export function PageHeader({ title, sub, eyebrow, action }: { title: string; sub?: string; eyebrow?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <p className="mb-1 text-sm text-slate-500">{eyebrow}</p>}
        <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.025em] sm:text-[32px]">{title}</h1>
        {sub && <p className="mt-1.5 text-[15px] text-slate-500">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function Section({
  title,
  sub,
  children,
  id,
  action,
  flush,
}: {
  title?: string;
  sub?: string;
  children: React.ReactNode;
  id?: string;
  action?: React.ReactNode;
  /** No inner padding at the top (for lists that start right away). */
  flush?: boolean;
}) {
  return (
    <section id={id} className={`card scroll-mt-6 ${flush ? "py-2" : ""}`}>
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            {title && <h2 className="text-lg font-semibold">{title}</h2>}
            {sub && <p className="mt-1 text-sm text-slate-500">{sub}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

const tone: Record<string, string> = {
  green: "bg-brand-100 text-brand-700",
  amber: "bg-[#FFF1E6] text-[#9A3412]",
  red: "bg-red-50 text-red-700",
  slate: "bg-slate-100 text-slate-600",
  blue: "bg-[#EEF4FF] text-[#1E3A8A]",
};

export function Badge({ children, color = "slate" }: { children: React.ReactNode; color?: keyof typeof tone }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${tone[color]}`}>{children}</span>;
}

/** Next to a patient's name when they have sent photos. */
export function PhotoBadge({ count }: { count: number }) {
  if (!count) return null;
  return <span className="shrink-0 whitespace-nowrap rounded-full bg-brand-100 px-2 py-0.5 text-[11px] font-semibold text-brand-700">{photoCountLabel(count)}</span>;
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
  manual: ["To pay", "amber"],
};
export function PayoutBadge({ status }: { status: PayoutStatus }) {
  const [label, color] = payoutMap[status];
  return <Badge color={color}>{label}</Badge>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl bg-slate-50 px-6 py-8 text-center text-[15px] text-slate-500">{children}</div>;
}

export function Stat({ label, value, sub, dark }: { label: string; value: string; sub?: string; dark?: boolean }) {
  return (
    <div className={`min-w-0 rounded-card p-5 sm:p-6 ${dark ? "bg-ink text-white" : "bg-white"}`}>
      <div className={`text-[13px] ${dark ? "text-slate-400" : "text-slate-500"}`}>{label}</div>
      <div className="mt-2 truncate text-[22px] font-semibold tabular-nums tracking-[-0.02em] sm:text-[28px]">{value}</div>
      {sub && <div className={`mt-1 text-[13px] ${dark ? "text-slate-300" : "text-slate-500"}`}>{sub}</div>}
    </div>
  );
}

export function Notice({ children, tone: t = "blue", title }: { children: React.ReactNode; tone?: "blue" | "amber" | "green"; title?: string }) {
  const c = { blue: "bg-[#EEF4FF] text-[#1E3A8A]", amber: "bg-[#FFF7ED] text-[#7C2D12]", green: "bg-brand-50 text-brand-900" }[t];
  return (
    <div className={`rounded-card p-5 text-sm leading-relaxed ${c}`}>
      {title && <div className="mb-1 text-[15px] font-semibold">{title}</div>}
      {children}
    </div>
  );
}

/** Two-way segmented control made of links (keeps it server-rendered). */
export function Segmented({ items }: { items: { href: string; label: string; on: boolean }[] }) {
  return (
    <div className="inline-flex gap-1 rounded-[13px] bg-[#ECEAE7] p-1">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          className={`rounded-[10px] px-3.5 py-2 text-sm ${i.on ? "bg-white font-semibold text-ink shadow-soft" : "font-medium text-slate-700"}`}
        >
          {i.label}
        </Link>
      ))}
    </div>
  );
}

export function Avatar({ name, size = "md" }: { name: string; size?: "md" | "lg" | "xl" }) {
  const initials = name.replace(/^Dr\.?\s*/i, "").split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  const cls = { md: "h-10 w-10 rounded-full text-sm", lg: "h-12 w-12 rounded-[15px] text-base", xl: "h-24 w-24 rounded-[28px] text-[32px]" }[size];
  return <span className={`grid shrink-0 place-items-center bg-brand-100 font-semibold text-brand-700 ${cls}`}>{initials}</span>;
}
