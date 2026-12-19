import Link from "next/link";
import { Logo } from "@/components/icons";
import { SiteFooter } from "@/components/SiteFooter";
import { env } from "@/lib/env";
import { legal } from "@/lib/legal";

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  const name = env.platformName();
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-[1120px] items-center justify-between px-5 py-5 sm:px-6">
        <Link href="/"><Logo name={name} /></Link>
      </header>
      <main className="legal mx-auto max-w-[720px] px-5 pb-16 pt-6 sm:px-6">
        {children}
        <p className="mt-10 text-xs text-slate-400">Last updated: {legal.lastUpdated}</p>
      </main>
      <SiteFooter name={name} />
    </div>
  );
}
