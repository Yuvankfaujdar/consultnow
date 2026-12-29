import Link from "next/link";
import { formatInTimeZone } from "date-fns-tz";
import { requireDoctor } from "@/lib/auth";
import { db, must } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { formatINR } from "@/lib/money";
import { doctorDues } from "@/lib/payouts";
import { todayIn } from "@/lib/slots";
import { CopyButton } from "@/components/CopyButton";
import { Icon } from "@/components/icons";
import { Empty, Notice, PageHeader, PhotoBadge } from "@/components/ui";
import type { Booking } from "@/lib/types";

type Row = Pick<Booking, "id" | "starts_at" | "ends_at" | "minutes" | "patient_name" | "patient_phone" | "type_name" | "reason" | "meet_link" | "mode" | "photo_paths">;

function greeting(tz: string) {
  const h = Number(formatInTimeZone(new Date(), tz, "H"));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

function untilLabel(start: Date, end: Date) {
  const now = Date.now();
  if (now >= start.getTime() && now < end.getTime()) return "Happening now";
  const mins = Math.round((start.getTime() - now) / 60000);
  if (mins < 60) return `Next · in ${Math.max(mins, 1)} min`;
  if (mins < 24 * 60) return `Next · in ${Math.round(mins / 60)} h`;
  return "Next";
}

export default async function DoctorToday() {
  const v = await requireDoctor();
  const staff = v.role === "staff";
  const doctor = must(await db().from("doctors").select("slug, full_name, timezone").eq("id", v.doctorId).single());
  const tz = doctor.timezone as string;
  const nowIso = new Date().toISOString();
  const rows = must(
    await db()
      .from("bookings")
      .select("id, starts_at, ends_at, minutes, patient_name, patient_phone, type_name, reason, meet_link, mode, photo_paths")
      .eq("doctor_id", v.doctorId)
      .eq("status", "confirmed")
      .gte("ends_at", nowIso)
      .order("starts_at")
      .limit(40),
  ) as Row[];

  const today = todayIn(tz);
  const dayOf = (iso: string) => formatInTimeZone(new Date(iso), tz, "yyyy-MM-dd");
  const todays = rows.filter((r) => dayOf(r.starts_at) === today);
  const next = rows[0];
  const laterToday = todays.filter((r) => r.id !== next?.id);
  const comingUp = rows.filter((r) => dayOf(r.starts_at) !== today && r.id !== next?.id).slice(0, 8);

  let earned = { paise: 0, count: 0, owed: 0 };
  if (!staff) {
    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
    const [m, dues] = await Promise.all([
      db().from("bookings").select("doctor_share_paise").eq("doctor_id", v.doctorId).in("status", ["confirmed", "completed"]).gte("paid_at", monthStart),
      doctorDues(v.doctorId),
    ]);
    const list = must(m);
    earned = {
      paise: list.reduce((a, r) => a + r.doctor_share_paise, 0),
      count: list.length,
      owed: dues[0] ? dues[0].duePaise + dues[0].upcomingPaise : 0,
    };
  }
  const link = `${env.appUrl()}/d/${doctor.slug}`;
  const firstName = String(doctor.full_name);

  return (
    <>
      <PageHeader
        eyebrow={`${formatInTimeZone(new Date(), tz, "EEEE, d MMMM")} · ${todays.length} consultation${todays.length === 1 ? "" : "s"} today`}
        title={staff ? `${firstName}'s day` : `${greeting(tz)}, ${firstName}`}
      />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
        <div className="min-w-0 space-y-5">
          {next ? <NextCard b={next} tz={tz} staff={staff} /> : <Empty>No upcoming consultations. Share your booking link to get bookings.</Empty>}

          {laterToday.length > 0 && <List title="Later today" rows={laterToday} tz={tz} staff={staff} />}
          {comingUp.length > 0 && <List title="Coming up" rows={comingUp} tz={tz} staff={staff} showDay />}
        </div>

        <aside className="min-w-0 space-y-4">
          {!staff && (
            <Link href="/doctor/earnings" className="block rounded-card bg-white p-6 transition hover:shadow-soft">
              <div className="text-[13px] text-slate-500">Earned in {formatInTimeZone(new Date(), tz, "MMMM")}</div>
              <div className="mt-1.5 text-[28px] font-semibold tabular-nums tracking-[-0.02em]">{formatINR(earned.paise)}</div>
              <div className="mt-1 text-[13px] text-slate-500">
                {earned.count} consultations · {formatINR(earned.owed)} not yet paid to you
              </div>
            </Link>
          )}
          <div className="rounded-card bg-white p-6">
            <div className="text-[13px] text-slate-500">{staff ? "Clinic booking link" : "Your booking link"}</div>
            <a href={link} target="_blank" rel="noreferrer" className="mt-1.5 block break-all text-[15px] font-semibold text-ink">
              {link.replace(/^https?:\/\//, "")}
            </a>
            <div className="mt-4"><CopyButton text={link} /></div>
          </div>
          {staff ? (
            <div className="rounded-card bg-slate-100 p-5 text-[13px] leading-relaxed text-slate-700">
              <div className="mb-1 text-sm font-semibold text-ink">Staff view</div>
              Fees, earnings and clinical notes are only visible to the doctor. To cancel or change a consultation, ask the doctor.
            </div>
          ) : (
            <Notice title="See bookings in Google Calendar">
              Open Google&apos;s “shared a calendar with you” email and tap <b>Add this calendar</b>. Every consultation then shows up there with its Meet link.
            </Notice>
          )}
        </aside>
      </div>
    </>
  );
}

function NextCard({ b, tz, staff }: { b: Row; tz: string; staff: boolean }) {
  const start = new Date(b.starts_at);
  const end = new Date(b.ends_at);
  return (
    <section className="rounded-[24px] bg-ink p-6 text-white sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="rounded-full bg-white/[0.12] px-2.5 py-1 text-[13px] font-semibold">{untilLabel(start, end)}</span>
        <span className="text-sm text-white/75">
          {formatInTimeZone(start, tz, "EEE d MMM · h:mm")} – {formatInTimeZone(end, tz, "h:mm a")}
        </span>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <h2 className="text-[26px] font-semibold tracking-[-0.02em]">{b.patient_name}</h2>
        <PhotoBadge count={b.photo_paths.length} />
      </div>
      <p className="mt-1 text-[15px] text-white/80">
        {b.type_name} · {b.minutes} min{staff ? ` · ${b.patient_phone}` : ""}
      </p>
      {b.reason && <p className="mt-3.5 rounded-[14px] bg-white/[0.08] px-3.5 py-3 text-[15px] leading-relaxed">“{b.reason}”</p>}
      <div className="mt-5 flex flex-wrap gap-2.5">
        {b.meet_link ? (
          <a href={b.meet_link} target="_blank" rel="noreferrer" className="btn bg-white text-ink hover:bg-slate-100">
            <Icon.video /> Join Google Meet
          </a>
        ) : (
          <span className="btn bg-white/10 text-white/80">{b.mode === "in_clinic" ? "In-clinic visit" : "Meet link being created…"}</span>
        )}
        <Link href={`/doctor/bookings/${b.id}`} className="btn border border-white/30 text-white hover:bg-white/10">
          {staff ? "Patient details" : "Open notes"}
        </Link>
        {staff && (
          <a href={`tel:${b.patient_phone}`} className="btn border border-white/30 text-white hover:bg-white/10">Call patient</a>
        )}
      </div>
    </section>
  );
}

function List({ title, rows, tz, staff, showDay }: { title: string; rows: Row[]; tz: string; staff: boolean; showDay?: boolean }) {
  return (
    <div>
      <h3 className="mb-2.5 text-[15px] font-semibold">{title}</h3>
      <section className="rounded-card bg-white px-5 sm:px-6">
        {rows.map((r, i) => (
          <Link
            key={r.id}
            href={`/doctor/bookings/${r.id}`}
            className={`flex items-center gap-4 py-4 ${i < rows.length - 1 ? "border-b border-line" : ""}`}
          >
            <div className="w-[76px] shrink-0">
              {showDay && <div className="text-xs text-slate-500">{formatInTimeZone(new Date(r.starts_at), tz, "EEE d MMM")}</div>}
              <div className="font-semibold">{formatInTimeZone(new Date(r.starts_at), tz, "h:mm a")}</div>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate font-medium">{r.patient_name}</span>
                <PhotoBadge count={r.photo_paths.length} />
              </div>
              <div className="truncate text-[13px] text-slate-500">
                {r.type_name} · {r.minutes} min{staff ? ` · ${r.patient_phone}` : r.reason ? ` · ${r.reason}` : ""}
              </div>
            </div>
            <Icon.chevron size={16} className="shrink-0 text-slate-400" />
          </Link>
        ))}
      </section>
    </div>
  );
}
