import Link from "next/link";
import { formatInTimeZone } from "date-fns-tz";
import { requireDoctor } from "@/lib/auth";
import { db, must } from "@/lib/supabase/admin";
import { addDays, todayIn, zoned } from "@/lib/slots";
import { assignQueueTokens, bookingUrl, expireStaleHolds } from "@/lib/booking";
import { formatINR } from "@/lib/money";
import { canAddPhotos, MAX_PHOTOS } from "@/lib/photo-limits";
import { QueueBoard, type QueueRow } from "./QueueBoard";
import type { Booking } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Queue" };

export default async function QueuePage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const v = await requireDoctor();
  const doctor = must(await db().from("doctors").select("full_name, specialization, timezone").eq("id", v.doctorId).single());
  const tz = doctor.timezone as string;
  const today = todayIn(tz);
  const { date: q } = await searchParams;
  const date = q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : today;
  const from = zoned(date, "00:00", tz);
  const to = zoned(addDays(date, 1), "00:00", tz);

  await expireStaleHolds(v.doctorId);
  await assignQueueTokens(v.doctorId, new Date(from.getTime() + 12 * 3600_000), tz);

  const rows = must(
    await db()
      .from("bookings")
      .select("id, access_token, status, starts_at, minutes, patient_name, patient_phone, type_name, reason, meet_link, amount_paise, mode, queue_only, queue_token, visit_status, payment_method, desk_paid_at, hold_expires_at, ends_at, photo_paths")
      .eq("doctor_id", v.doctorId)
      .in("status", ["pending_payment", "confirmed", "completed"])
      .gte("starts_at", from.toISOString())
      .lt("starts_at", to.toISOString())
      .order("queue_token", { ascending: true, nullsFirst: false })
      .order("starts_at"),
  ) as Booking[];

  const list: QueueRow[] = rows.map((b) => {
    const unpaidLink = b.status === "pending_payment";
    const pay = unpaidLink
      ? "Payment link sent"
      : b.payment_method === "free" || b.amount_paise === 0
        ? "No charge"
        : b.payment_method === "desk"
          ? b.desk_paid_at ? `Paid at desk ${formatINR(b.amount_paise)}` : `Due at desk ${formatINR(b.amount_paise)}`
          : "Paid online";
    return {
      id: b.id,
      token: b.queue_token,
      name: b.patient_name,
      phone: b.patient_phone,
      video: b.mode === "online",
      time: b.queue_only ? "Walk-in" : formatInTimeZone(new Date(b.starts_at), tz, "h:mm a"),
      reason: b.reason,
      type: b.type_name,
      pay,
      dueAtDesk: b.payment_method === "desk" && !b.desk_paid_at && b.amount_paise > 0,
      unpaidLink,
      payUrl: unpaidLink ? bookingUrl(b) : null,
      meet: b.meet_link,
      visit: b.visit_status,
      photos: b.photo_paths.length,
      photoUrl: canAddPhotos(b) && b.photo_paths.length < MAX_PHOTOS ? bookingUrl(b) : null,
    };
  });

  const dayLabel = date === today ? "Today" : date === addDays(today, 1) ? "Tomorrow" : date === addDays(today, -1) ? "Yesterday" : "";
  const nav = (d: string) => `/doctor/queue${d === today ? "" : `?date=${d}`}`;

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-4 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-slate-500">{doctor.full_name}{doctor.specialization ? ` · ${doctor.specialization}` : ""}</p>
          <h1 className="text-[26px] font-semibold tracking-[-0.02em]">
            {dayLabel ? `${dayLabel}, ` : ""}{formatInTimeZone(new Date(`${date}T12:00:00Z`), "UTC", "EEE d MMM")}
          </h1>
        </div>
        <div className="flex shrink-0 gap-1.5">
          <Link href={nav(addDays(date, -1))} aria-label="Previous day" className="grid h-11 w-11 place-items-center rounded-xl border border-slate-200 bg-white">‹</Link>
          {date !== today && <Link href={nav(today)} className="grid h-11 place-items-center rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold">Today</Link>}
          <Link href={nav(addDays(date, 1))} aria-label="Next day" className="grid h-11 w-11 place-items-center rounded-xl border border-slate-200 bg-white">›</Link>
        </div>
      </div>
      <QueueBoard rows={list} isToday={date === today} />
    </div>
  );
}
