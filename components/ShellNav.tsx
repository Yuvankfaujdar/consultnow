"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";

export type NavItem = { href: string; label: string; short?: string; icon: IconName };

function isActive(path: string, href: string, all: NavItem[]) {
  // Exactly one item is active: an exact match, else the deepest link the path sits under.
  if (all.some((l) => l.href === path)) return path === href;
  const matches = all.filter((l) => path.startsWith(l.href + "/")).sort((a, b) => b.href.length - a.href.length);
  return matches[0]?.href === href;
}

export function SideNav({ links }: { links: NavItem[] }) {
  const path = usePathname();
  return (
    <nav className="flex flex-col gap-1">
      {links.map((l) => {
        const I = Icon[l.icon];
        const on = isActive(path, l.href, links);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={on ? "page" : undefined}
            className={`flex items-center gap-3 rounded-xl px-3 py-[11px] text-[15px] transition ${
              on ? "bg-white font-semibold text-ink shadow-soft" : "font-medium text-slate-700 hover:bg-white/60"
            }`}
          >
            <I />
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function TabBar({ links }: { links: NavItem[] }) {
  const path = usePathname();
  return (
    <nav
      aria-label="Sections"
      className="fixed inset-x-0 bottom-0 z-30 grid border-t border-slate-200 bg-white px-2 pb-[max(env(safe-area-inset-bottom),10px)] pt-2 lg:hidden"
      style={{ gridTemplateColumns: `repeat(${links.length}, minmax(0, 1fr))` }}
    >
      {links.map((l) => {
        const I = Icon[l.icon];
        const on = isActive(path, l.href, links);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={on ? "page" : undefined}
            className={`flex flex-col items-center gap-1 py-1.5 text-[11px] ${on ? "font-semibold text-brand-600" : "font-medium text-slate-500"}`}
          >
            <I size={22} />
            <span className="max-w-full truncate">{l.short ?? l.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
