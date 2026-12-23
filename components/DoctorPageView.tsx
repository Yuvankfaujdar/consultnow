import { SiteFooter } from "@/components/SiteFooter";
import Link from "next/link";
import { env } from "@/lib/env";
import { BookingWidget } from "@/components/BookingWidget";
import { Icon, Logo } from "@/components/icons";
import { Avatar } from "@/components/ui";
import type { PublicDoctor } from "@/lib/types";
import type { ConsultationType } from "@/lib/pricing";

const STEPS = [
  { icon: "calendar", title: "Pick a time", text: "Pay securely by UPI or card." },
  { icon: "mail", title: "Get your link", text: "A Google Meet invite lands in your email." },
  { icon: "video", title: "Join the call", text: "From your phone or laptop." },
] as const;

export function DoctorPageView({ data }: { data: { doctor: PublicDoctor; types: ConsultationType[] } }) {
  const { doctor: d, types } = data;

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-[1120px] items-center justify-between px-5 py-5 sm:px-6">
        <Link href="/"><Logo name={env.platformName()} /></Link>
        <span className="text-[13px] text-slate-500">Online consultation</span>
      </header>

      <main className="mx-auto grid max-w-[1120px] items-start gap-8 px-5 pb-16 sm:px-6 lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-x-12 lg:gap-y-0">
        <section className="min-w-0 pt-2 lg:col-start-1 lg:row-start-1 lg:pt-6">
          <div className="flex items-center gap-5">
            {d.photo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={d.photo_url} alt={d.full_name} className="h-20 w-20 shrink-0 rounded-[24px] object-cover sm:h-24 sm:w-24 sm:rounded-[28px]" />
            ) : (
              <Avatar name={d.full_name} size="xl" />
            )}
            <div className="min-w-0">
              <h1 className="text-[28px] font-semibold leading-[1.1] tracking-[-0.025em] sm:text-[36px]">{d.full_name}</h1>
              <p className="mt-2 text-[15px] text-slate-700 sm:text-[17px]">
                {[d.specialization, d.qualifications].filter(Boolean).join(" · ")}
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-2">
            <span className="chip">
              <Icon.shield size={14} className="text-brand-600" />
              Reg. {d.registration_number} · {d.medical_council}
            </span>
            {d.experience_years != null && <span className="chip">{d.experience_years} years</span>}
            {d.languages.length > 0 && <span className="chip">{d.languages.join(", ")}</span>}
          </div>

          {d.bio && <p className="mt-7 max-w-[560px] whitespace-pre-line text-base leading-[1.65] text-slate-700">{d.bio}</p>}
        </section>

        <aside className="w-full min-w-0 rounded-[24px] bg-white p-5 shadow-lift sm:p-7 lg:sticky lg:top-6 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-6">
          <BookingWidget
            doctor={{ id: d.id, slug: d.slug, full_name: d.full_name, timezone: d.timezone, booking_window_days: d.booking_window_days }}
            types={types}
            platformName={env.platformName()}
          />
        </aside>

        <section className="min-w-0 lg:col-start-1 lg:row-start-2">
          <div className="mb-9 hidden h-px bg-slate-200 lg:mt-9 lg:block" />

          <h2 className="mb-5 text-[19px] font-semibold">How it works</h2>
          <div className="grid gap-5 sm:grid-cols-3">
            {STEPS.map((s) => {
              const I = Icon[s.icon];
              return (
                <div key={s.title} className="flex gap-4 sm:block">
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white"><I size={20} /></div>
                  <div>
                    <div className="text-[15px] font-semibold sm:mt-3">{s.title}</div>
                    <div className="mt-1 text-sm leading-normal text-slate-500">{s.text}</div>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-8 text-[13px] text-slate-500">Not for emergencies. In an emergency, call 112.</p>
        </section>
      </main>
      <SiteFooter name={env.platformName()} />
    </div>
  );
}
