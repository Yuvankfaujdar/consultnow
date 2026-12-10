import Link from "next/link";
import { Logo } from "@/components/icons";
import { SideNav, TabBar, type NavItem } from "@/components/ShellNav";

export type { NavItem };

/** Signed-in layout: sidebar on laptops, top bar and bottom tabs on phones. */
export function Shell({
  who,
  sub,
  links,
  home,
  children,
}: {
  who: string;
  sub?: string;
  links: NavItem[];
  home: string;
  children: React.ReactNode;
}) {
  const name = process.env.NEXT_PUBLIC_PLATFORM_NAME ?? "ConsultNow";
  const signOut = (
    <form action="/auth/signout" method="post">
      <button className="text-[13px] font-semibold text-brand-600 hover:text-brand-700">Sign out</button>
    </form>
  );
  return (
    <div className="min-h-screen lg:flex">
      <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col px-4 py-6 lg:flex">
        <Link href={home} className="px-2.5 pb-5"><Logo name={name} /></Link>
        <SideNav links={links} />
        <div className="mt-auto space-y-1 px-3 pt-4 text-[13px] text-slate-500">
          <div className="truncate font-medium text-slate-700" title={who}>{who}</div>
          {sub && <div className="truncate">{sub}</div>}
          {signOut}
        </div>
      </aside>
      <header className="flex items-center justify-between px-5 pb-1 pt-5 lg:hidden">
        <Link href={home}><Logo name={name} /></Link>
        {signOut}
      </header>
      <main className="min-w-0 flex-1 px-5 pb-28 pt-4 sm:px-8 lg:px-10 lg:pb-14 lg:pt-9">
        <div className="mx-auto max-w-[1040px] lg:mx-0">{children}</div>
      </main>
      {links.length > 1 && <TabBar links={links} />}
    </div>
  );
}
