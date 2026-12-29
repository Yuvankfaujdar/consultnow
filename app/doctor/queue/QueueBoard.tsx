"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { markDeskPaid, setVisitStatus } from "./actions";
import { PhotoBadge } from "@/components/ui";
import { askForPhotosText, whatsappLink } from "@/lib/whatsapp";
import type { VisitStatus } from "@/lib/types";

export type QueueRow = {
  id: string;
  token: number | null;
  name: string;
  phone: string;
  video: boolean;
  time: string;
  reason: string;
  type: string;
  pay: string;
  dueAtDesk: boolean;
  unpaidLink: boolean;
  payUrl: string | null;
  meet: string | null;
  visit: VisitStatus;
  /** How many photos the patient sent. */
  photos: number;
  /** The patient's page, while they can still add photos there. */
  photoUrl: string | null;
};

type Filter = "All" | "In clinic" | "Video";
const ORDER: Record<VisitStatus, number> = { with_doctor: 0, waiting: 1, booked: 2, no_show: 3, done: 4 };

export function QueueBoard({ rows, isToday }: { rows: QueueRow[]; isToday: boolean }) {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("All");
  const [pending, start] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [err, setErr] = useState("");

  // Keep the board fresh for everyone at the desk and the doctor.
  useEffect(() => {
    const t = setInterval(() => router.refresh(), 30_000);
    return () => clearInterval(t);
  }, [router]);

  const run = (id: string, fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setErr("");
    setBusyId(id);
    start(async () => {
      const r = await fn();
      if (!r.ok) setErr(r.error ?? "Something went wrong");
      router.refresh();
      setBusyId(null);
    });
  };
  const move = (id: string, to: VisitStatus) => run(id, () => setVisitStatus(id, to));

  const now = rows.find((r) => r.visit === "with_doctor");
  const shown = rows
    .filter((r) => r.visit !== "with_doctor")
    .filter((r) => filter === "All" || (filter === "Video" ? r.video : !r.video))
    .sort((a, b) => ORDER[a.visit] - ORDER[b.visit] || (a.token ?? 999) - (b.token ?? 999));
  const waiting = rows.filter((r) => r.visit === "waiting" || r.visit === "booked").length;
  const seen = rows.filter((r) => r.visit === "done").length;
  const atDesk = rows.filter((r) => r.visit === "waiting").length;

  return (
    <div className="pb-28">
      <div className="grid grid-cols-3 gap-2">
        <Stat n={String(waiting)} label="To see" />
        <Stat n={String(seen)} label="Seen" />
        <Stat n={String(atDesk)} label="Waiting at clinic" />
      </div>

      {now && (
        <section className="mt-3.5 rounded-[18px] bg-brand-600 p-4 text-white">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-[0.04em] text-white/85">
            <span>With doctor now</span>
            <span className="normal-case tracking-normal">{now.video ? "Video call" : "In clinic"}</span>
          </div>
          <div className="mt-2.5 flex items-center gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/15 text-[17px] font-bold">{now.token ?? "–"}</span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-base font-semibold">{now.name}</span>
                <PhotoBadge count={now.photos} />
              </div>
              <div className="truncate text-[13px] text-white/85">{[now.reason, now.pay].filter(Boolean).join(" · ")}</div>
            </div>
            {now.video && now.meet && (
              <a href={now.meet} target="_blank" rel="noreferrer" className="hidden min-h-[44px] items-center rounded-xl bg-white/15 px-3.5 text-sm font-semibold sm:inline-flex">Join Meet</a>
            )}
            <button type="button" disabled={pending} onClick={() => move(now.id, "done")} className="min-h-[44px] rounded-xl bg-white px-4 text-sm font-semibold text-brand-700 disabled:opacity-60">
              Done
            </button>
          </div>
          {now.video && now.meet && (
            <a href={now.meet} target="_blank" rel="noreferrer" className="mt-3 flex min-h-[44px] items-center justify-center rounded-xl bg-white/15 text-sm font-semibold sm:hidden">Join Meet</a>
          )}
        </section>
      )}

      <div className="mt-4 grid grid-cols-3 gap-1 rounded-xl bg-[#E9E7E3] p-1" role="tablist" aria-label="Filter">
        {(["All", "In clinic", "Video"] as Filter[]).map((f) => (
          <button key={f} type="button" role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}
            className={`min-h-[40px] rounded-[9px] text-sm font-semibold ${filter === f ? "bg-white text-ink shadow-[0_1px_3px_rgba(0,0,0,0.12)]" : "text-slate-600"}`}>
            {f}
          </button>
        ))}
      </div>

      {err && <p className="mt-3 rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{err}</p>}

      <div className="mt-3 space-y-2">
        {shown.length === 0 && (
          <p className="rounded-2xl bg-white p-6 text-center text-sm text-slate-500">
            {rows.length ? "No one here." : isToday ? "No patients yet today. Tap Add patient when someone walks in." : "No patients on this day."}
          </p>
        )}
        {shown.map((r) => (
          <Row key={r.id} r={r} busy={pending && busyId === r.id} move={move} markPaid={() => run(r.id, () => markDeskPaid(r.id))} />
        ))}
      </div>

      <div className="above-tabbar fixed inset-x-0 z-20 border-t border-slate-200 bg-white px-4 pb-3 pt-3 lg:left-auto lg:right-8 lg:w-[360px] lg:rounded-t-2xl lg:border-x">
        <Link href="/doctor/queue/add" className="btn-primary flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[14px] text-base">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          Add patient
        </Link>
      </div>
    </div>
  );
}

function Stat({ n, label }: { n: string; label: string }) {
  return (
    <div className="rounded-[14px] bg-white px-3 py-2.5">
      <div className="text-xl font-bold tabular-nums">{n}</div>
      <div className="text-xs text-slate-500">{label}</div>
    </div>
  );
}

function Row({ r, busy, move, markPaid }: { r: QueueRow; busy: boolean; move: (id: string, to: VisitStatus) => void; markPaid: () => void }) {
  const [copied, setCopied] = useState(false);
  const finished = r.visit === "done" || r.visit === "no_show";
  const primary =
    r.unpaidLink ? null
    : r.visit === "waiting" ? { label: "Call in", to: "with_doctor" as const, strong: true }
    : r.visit === "booked" ? (r.video ? { label: "Start", to: "with_doctor" as const, strong: true } : { label: "Check in", to: "waiting" as const, strong: false })
    : null;
  const more: { label: string; act: () => void }[] = [];
  if (r.dueAtDesk) more.push({ label: "Mark paid", act: markPaid });
  if (r.visit === "booked" || r.visit === "waiting") more.push({ label: "No-show", act: () => move(r.id, "no_show") });
  if (r.visit === "waiting") more.push({ label: "Not arrived yet", act: () => move(r.id, "booked") });
  if (r.visit === "no_show") more.push({ label: "Arrived after all", act: () => move(r.id, "waiting") });
  if (r.visit === "done") more.push({ label: "Call in again", act: () => move(r.id, "with_doctor") });
  const wa = r.payUrl ? whatsappLink(r.phone, `Hello ${r.name}, please pay for your video consultation here: ${r.payUrl}`) : null;

  return (
    <div className={`rounded-2xl border bg-white p-3 ${r.visit === "waiting" ? "border-brand-200" : "border-transparent"} ${finished ? "opacity-80" : ""}`}>
      <div className="flex items-center gap-3">
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[15px] font-bold ${r.visit === "waiting" ? "bg-brand-50 text-brand-700" : "bg-slate-100 text-ink"}`}>
          {r.token ?? "–"}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className={`truncate text-[15px] font-semibold ${finished ? "text-slate-500" : ""}`}>{r.name}</span>
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${r.video ? "bg-[#E6EEFB] text-[#1F4E9E]" : "bg-slate-100 text-slate-700"}`}>
              {r.video ? "Video" : "In clinic"}
            </span>
            <PhotoBadge count={r.photos} />
          </div>
          <div className="mt-0.5 text-xs leading-snug text-slate-600">
            {[r.time, r.reason || r.type, r.pay, r.visit === "waiting" ? "Arrived" : ""].filter(Boolean).join(" · ")}
          </div>
        </div>
        {primary && (
          <button type="button" disabled={busy} onClick={() => move(r.id, primary.to)}
            className={`min-h-[40px] shrink-0 rounded-xl border px-3.5 text-[13px] font-semibold disabled:opacity-60 ${primary.strong ? "border-brand-600 bg-brand-600 text-white" : "border-slate-300 bg-white text-ink"}`}>
            {busy ? "…" : primary.label}
          </button>
        )}
        {finished && <span className="shrink-0 px-1 text-xs font-semibold text-slate-500">{r.visit === "done" ? "Seen" : "No-show"}</span>}
        {more.length > 0 && (
          <details className="relative shrink-0">
            <summary aria-label="More actions" className="grid h-10 w-9 cursor-pointer list-none place-items-center rounded-xl text-slate-500 hover:bg-slate-100">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="12" cy="19" r="1.8" /></svg>
            </summary>
            <div className="absolute right-0 z-10 mt-1 w-44 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
              {more.map((m) => (
                <button key={m.label} type="button" onClick={(e) => { (e.currentTarget.closest("details") as HTMLDetailsElement).open = false; m.act(); }}
                  className="block w-full px-3.5 py-2.5 text-left text-sm hover:bg-slate-50">
                  {m.label}
                </button>
              ))}
              {r.photoUrl && (
                <a href={whatsappLink(r.phone, askForPhotosText(r.name, r.photoUrl))} target="_blank" rel="noreferrer"
                  onClick={(e) => { (e.currentTarget.closest("details") as HTMLDetailsElement).open = false; }}
                  className="block px-3.5 py-2.5 text-sm hover:bg-slate-50">Ask for photos on WhatsApp</a>
              )}
              <a href={`tel:${r.phone}`} className="block px-3.5 py-2.5 text-sm hover:bg-slate-50">Call {r.phone}</a>
            </div>
          </details>
        )}
      </div>
      {r.payUrl && wa && (
        <div className="mt-2.5 flex flex-wrap gap-2 pl-[52px]">
          <a href={wa} target="_blank" rel="noreferrer" className="inline-flex min-h-[36px] items-center rounded-lg bg-[#E7F7EE] px-3 text-[13px] font-semibold text-[#14713D]">Send on WhatsApp</a>
          <button type="button" onClick={() => { navigator.clipboard.writeText(r.payUrl!); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
            className="inline-flex min-h-[36px] items-center rounded-lg border border-slate-200 px-3 text-[13px] font-semibold">
            {copied ? "Copied" : "Copy payment link"}
          </button>
        </div>
      )}
    </div>
  );
}
