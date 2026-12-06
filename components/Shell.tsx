import Link from "next/link";
import { NavLink } from "@/components/ui";

export function Shell({
  area,
  email,
  links,
  children,
}: {
  area: string;
  email: string;
  links: { href: string; label: string }[];
  children: React.ReactNode;
}) {
  const name = process.env.NEXT_PUBLIC_PLATFORM_NAME ?? "ConsultNow";
  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/" className="flex items-center gap-2 font-semibold">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-brand-600 text-sm text-white">+</span>
            {name}
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-500">{area}</span>
          </Link>
          <nav className="flex flex-1 flex-wrap gap-1">
            {links.map((l) => (
              <NavLink key={l.href} href={l.href}>{l.label}</NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-3 text-sm text-slate-500">
            <span className="hidden sm:inline">{email}</span>
            <form action="/auth/signout" method="post">
              <button className="btn-secondary btn-sm">Sign out</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </div>
  );
}
