import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db, must } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { PUBLIC_DOCTOR_FIELDS, type PublicDoctor } from "@/lib/types";
import type { ConsultationType } from "@/lib/pricing";
import { BookingWidget } from "@/components/BookingWidget";

export const dynamic = "force-dynamic";

async function load(slug: string) {
  const doctor = must(
    await db().from("doctors").select(PUBLIC_DOCTOR_FIELDS).eq("slug", slug).eq("is_active", true).maybeSingle(),
  ) as PublicDoctor | null;
  if (!doctor) return null;
  const types = must(
    await db()
      .from("consultation_types")
      .select("id, doctor_id, name, description, pricing_mode, duration_minutes, price_paise, per_minute_paise, min_minutes, max_minutes, minute_step, is_active, sort_order")
      .eq("doctor_id", doctor.id)
      .eq("is_active", true)
      .order("sort_order")
      .order("created_at"),
  ) as ConsultationType[];
  return { doctor, types };
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const data = await load((await params).slug);
  if (!data) return { title: "Doctor not found" };
  return {
    title: `Book an online consultation with ${data.doctor.full_name}`,
    description: [data.doctor.specialization, data.doctor.qualifications].filter(Boolean).join(" · "),
  };
}

export default async function DoctorPublicPage({ params }: { params: Promise<{ slug: string }> }) {
  const data = await load((await params).slug);
  if (!data) notFound();
  const { doctor: d, types } = data;
  const initials = d.full_name.replace(/^Dr\.?\s*/i, "").split(" ").map((p) => p[0]).slice(0, 2).join("");

  return (
    <div className="min-h-screen bg-gradient-to-b from-brand-50 to-slate-50">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:py-12">
        <div className="grid gap-6 lg:grid-cols-[1fr_1.15fr]">
          <aside className="space-y-4">
            <div className="card">
              <div className="flex items-center gap-4">
                {d.photo_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={d.photo_url} alt={d.full_name} className="h-20 w-20 rounded-2xl object-cover" />
                ) : (
                  <div className="grid h-20 w-20 place-items-center rounded-2xl bg-brand-100 text-2xl font-semibold text-brand-700">{initials}</div>
                )}
                <div>
                  <h1 className="text-xl font-semibold leading-tight">{d.full_name}</h1>
                  {d.specialization && <p className="text-brand-700">{d.specialization}</p>}
                  {d.qualifications && <p className="text-sm text-slate-500">{d.qualifications}</p>}
                </div>
              </div>
              <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
                {d.experience_years != null && (
                  <div><dt className="text-xs text-slate-500">Experience</dt><dd className="font-medium">{d.experience_years}+ years</dd></div>
                )}
                {d.languages.length > 0 && (
                  <div><dt className="text-xs text-slate-500">Languages</dt><dd className="font-medium">{d.languages.join(", ")}</dd></div>
                )}
                <div className="col-span-2"><dt className="text-xs text-slate-500">Registration</dt><dd className="font-medium">{d.registration_number} · {d.medical_council}</dd></div>
              </dl>
              {d.bio && <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-slate-600">{d.bio}</p>}
            </div>
            <div className="card text-sm text-slate-600">
              <h2 className="font-semibold text-slate-900">How it works</h2>
              <ol className="mt-2 list-decimal space-y-1 pl-5">
                <li>Pick a time and pay securely online.</li>
                <li>You get an email with a Google Meet link and a calendar invite.</li>
                <li>Join from your phone or computer at the booked time. No app download needed on a computer.</li>
              </ol>
              <p className="mt-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">Not for emergencies. In an emergency call 112 or go to the nearest hospital.</p>
            </div>
          </aside>
          <main className="card">
            <h2 className="mb-4 text-lg font-semibold">Book an online consultation</h2>
            <BookingWidget
              doctor={{ id: d.id, full_name: d.full_name, timezone: d.timezone, booking_window_days: d.booking_window_days }}
              types={types}
              platformName={env.platformName()}
            />
          </main>
        </div>
        <p className="mt-8 text-center text-xs text-slate-400">Powered by {env.platformName()}</p>
      </div>
    </div>
  );
}
