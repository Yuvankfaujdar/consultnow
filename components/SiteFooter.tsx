import Link from "next/link";

const LINKS = [
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
  { href: "/refund-policy", label: "Refunds & cancellations" },
  { href: "/contact", label: "Contact" },
];

export function SiteFooter({ name }: { name: string }) {
  return (
    <footer className="mx-auto max-w-[1120px] px-5 pb-8 pt-6 sm:px-6">
      <nav className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-slate-500">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} className="hover:text-slate-800">{l.label}</Link>
        ))}
      </nav>
      <p className="mt-3 text-center text-xs text-slate-400">© {new Date().getFullYear()} {name}</p>
    </footer>
  );
}
