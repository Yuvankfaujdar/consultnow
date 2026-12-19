import Link from "next/link";
import { Icon, Logo } from "@/components/icons";
import { SiteFooter } from "@/components/SiteFooter";

const FEATURES = [
  { icon: "calendar", title: "Your booking link", text: "Share it on WhatsApp, Instagram or your Google profile. Patients book in under a minute." },
  { icon: "wallet", title: "Paid before the call", text: "Charge per slot or per minute. No more chasing payments after the consultation." },
  { icon: "video", title: "Meet link, sent for you", text: "Every booking lands on your Google Calendar with a video link." },
] as const;

export default function Home() {
  const name = process.env.NEXT_PUBLIC_PLATFORM_NAME ?? "ConsultNow";
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-[1120px] items-center justify-between px-5 py-5 sm:px-6">
        <Logo name={name} />
        <Link href="/login" className="btn-outline btn-sm">Sign in</Link>
      </header>
      <main className="mx-auto max-w-[1120px] px-5 pb-20 pt-12 sm:px-6 sm:pt-20">
        <h1 className="max-w-3xl text-[40px] font-semibold leading-[1.05] tracking-[-0.03em] sm:text-[56px]">
          Online consultations for your practice, ready in a day.
        </h1>
        <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-700">
          Your own booking page. Patients pick a time, pay by UPI or card, and get a Google Meet link by email. You see every consultation in one place.
        </p>
        <div className="mt-14 grid gap-4 sm:grid-cols-3">
          {FEATURES.map((f) => {
            const I = Icon[f.icon];
            return (
              <div key={f.title} className="card">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-600"><I size={20} /></div>
                <h2 className="mt-4 text-[17px] font-semibold">{f.title}</h2>
                <p className="mt-1.5 text-[15px] leading-normal text-slate-500">{f.text}</p>
              </div>
            );
          })}
        </div>
      </main>
      <SiteFooter name={name} />
    </div>
  );
}
