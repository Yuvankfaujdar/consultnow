"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { formatInTimeZone } from "date-fns-tz";
import { Spinner } from "@/components/Spinner";
import { addToQueue, lookupPatient, staffSlots } from "../actions";

type TypeOpt = { id: string; name: string; minutes: number; price: number; priceLabel: string; hidden: boolean };
type Mode = "in_clinic" | "online";
type Pay = "desk_later" | "desk_paid" | "link" | "free";
type Found = { fullName: string; email: string; age: number | null; gender: string | null; last: string | null };

const CONCERNS = ["Follow-up", "Acne", "Hair fall", "Pigmentation", "Rash or itching", "Eczema or psoriasis", "Fungal infection", "Skin allergy"];
const GENDERS = ["female", "male", "other"] as const;

const on = "border-brand-600 bg-brand-50 text-brand-700 ring-1 ring-brand-600";
const off = "border-slate-200 bg-white text-ink hover:border-slate-400";

export function AddPatientForm({ types, tz, days, hasCalendar }: { types: TypeOpt[]; tz: string; days: string[]; hasCalendar: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("in_clinic");
  const [phone, setPhone] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [age, setAge] = useState("");
  const [gender, setGender] = useState("");
  const [typeId, setTypeId] = useState(types[0]?.id ?? "");
  const [concerns, setConcerns] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [day, setDay] = useState(days[0]);
  const [when, setWhen] = useState<string>("next");
  const [slots, setSlots] = useState<string[] | null>(null);
  const [pay, setPay] = useState<Pay>("desk_later");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<{ token: number | null; payUrl: string } | null>(null);
  const lookedUp = useRef("");

  const type = types.find((t) => t.id === typeId);
  const video = mode === "online";
  const isToday = day === days[0];

  // Returning patient: fill in from their last visit once 10 digits are typed.
  useEffect(() => {
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 10 || lookedUp.current === digits) return;
    lookedUp.current = digits;
    lookupPatient(fullPhone(phone)).then((r) => {
      if (!r.ok || !r.data) return setFound(null);
      const p = r.data;
      setFound(p);
      setName((x) => x || p.fullName);
      setEmail((x) => x || p.email);
      setAge((x) => x || (p.age != null ? String(p.age) : ""));
      setGender((x) => x || (p.gender && p.gender !== "undisclosed" ? p.gender : ""));
    });
  }, [phone]);

  useEffect(() => {
    if (!typeId) return;
    let cancel = false;
    setSlots(null);
    staffSlots(typeId, day).then((r) => !cancel && setSlots(r.ok ? r.data : []));
    return () => {
      cancel = true;
    };
  }, [typeId, day]);

  // Keep "when" and "pay" valid when switching between in clinic and video.
  useEffect(() => {
    if (video && when === "next") setWhen("");
    if (!video && !when && isToday) setWhen("next");
    if (video && pay === "desk_later") setPay("link");
    if (!video && pay === "link") setPay("desk_later");
  }, [video]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!types.length) {
    return <p className="rounded-2xl bg-white p-6 text-sm text-slate-600">Add a consultation type with a price first, under Pricing &amp; hours.</p>;
  }

  if (done) {
    const raw = phone.replace(/\D/g, "");
    const wa = `https://wa.me/${raw.length === 10 ? `91${raw}` : raw}?text=${encodeURIComponent(`Hello ${name}, please pay for your video consultation here: ${done.payUrl}`)}`;
    return (
      <div className="rounded-[24px] bg-white p-6 text-center">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-brand-600 text-xl font-bold text-white">{done.token ?? "✓"}</div>
        <h1 className="mt-4 text-[22px] font-semibold">Payment link ready</h1>
        <p className="mt-1.5 text-sm text-slate-600">Send it to {name}. The slot is held for 30 minutes, and the Meet link goes out as soon as they pay.</p>
        <div className="mt-5 flex flex-col gap-2">
          <a href={wa} target="_blank" rel="noreferrer" className="btn min-h-[50px] rounded-[14px] bg-[#1DA851] text-base text-white hover:bg-[#178A43]">Send on WhatsApp</a>
          <button type="button" className="btn-secondary min-h-[50px] rounded-[14px] text-base" onClick={() => navigator.clipboard.writeText(done.payUrl)}>Copy link</button>
          <Link href="/doctor/queue" className="mt-2 text-sm font-semibold text-brand-600">Back to queue</Link>
        </div>
      </div>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (!when) return setErr("Pick a time");
    if (video && !email) return setErr("Add the patient's email. The video link is sent there.");
    setBusy(true);
    const r = await addToQueue({
      typeId,
      mode,
      when,
      patient: { fullName: name, phone: fullPhone(phone), email, age: age ? Number(age) : undefined, gender: gender || undefined },
      reason: [concerns.join(", "), note.trim()].filter(Boolean).join(". "),
      payment: pay,
    });
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    if (r.data.payUrl) return setDone({ token: r.data.token, payUrl: r.data.payUrl });
    router.push(r.data.date && r.data.date !== days[0] ? `/doctor/queue?date=${r.data.date}` : "/doctor/queue");
    router.refresh();
  }

  const payOpts: { v: Pay; label: string; sub: string }[] = video
    ? [
        { v: "link", label: "Send payment link", sub: "Share on WhatsApp. Slot held for 30 minutes." },
        { v: "desk_paid", label: "Already paid at clinic", sub: "Cash or UPI to the clinic" },
        { v: "free", label: "No charge", sub: "Free follow-up" },
      ]
    : [
        { v: "desk_later", label: "Pay at desk", sub: "Mark paid from the queue when they pay" },
        { v: "desk_paid", label: "Paid now", sub: "Cash or UPI received" },
        { v: "free", label: "No charge", sub: "Free follow-up" },
      ];
  const whenLabel = when === "next" ? null : when ? formatInTimeZone(new Date(when), tz, isToday ? "h:mm a" : "EEE d MMM, h:mm a") : null;
  const cta = video
    ? whenLabel ? `Book video call · ${whenLabel}` : "Pick a time"
    : when === "next" ? "Add to queue" : whenLabel ? `Book visit · ${whenLabel}` : "Pick a time";

  return (
    <form onSubmit={submit} className="pb-36">
      <Link href="/doctor/queue" className="-ml-1 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-brand-600">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
        Queue
      </Link>
      <h1 className="mb-4 mt-0.5 text-[24px] font-semibold tracking-[-0.02em]">Add a patient</h1>

      <div className="grid grid-cols-2 gap-1 rounded-[14px] bg-[#E9E7E3] p-1" role="radiogroup" aria-label="Where">
        {([["in_clinic", "In clinic", "Walk-in or visit"], ["online", "Video call", "Google Meet link"]] as const).map(([v, l, s]) => (
          <button key={v} type="button" role="radio" aria-checked={mode === v} onClick={() => setMode(v)}
            className={`rounded-[11px] px-2 py-2.5 text-center ${mode === v ? "bg-white shadow-[0_1px_3px_rgba(0,0,0,0.12)]" : ""}`}>
            <span className="block text-sm font-semibold">{l}</span>
            <span className="mt-0.5 block text-xs text-slate-500">{s}</span>
          </button>
        ))}
      </div>
      {video && !hasCalendar && (
        <p className="mt-3 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800">This doctor has no Google calendar yet, so the Meet link can&apos;t be created. Ask the admin to set it up.</p>
      )}

      <div className="mt-5 space-y-4">
        <div>
          <label className="label" htmlFor="ap-phone">Mobile number</label>
          <div className="flex h-[50px] overflow-hidden rounded-xl border border-slate-200 bg-white focus-within:ring-2 focus-within:ring-brand-600">
            <span className="grid place-items-center border-r border-slate-100 px-3 text-base text-slate-500">+91</span>
            <input id="ap-phone" className="min-w-0 flex-1 border-0 bg-transparent px-3.5 text-base outline-none" type="tel" inputMode="numeric" autoFocus
              value={phone} onChange={(e) => setPhone(e.target.value)} required placeholder="98765 43210" />
          </div>
          {found && (
            <p className="mt-2 rounded-xl bg-brand-50 px-3 py-2.5 text-[13px] text-brand-700">
              <b>Returning patient.</b> {found.fullName}{found.age != null ? `, ${found.age}` : ""}{found.last ? `. Last visit ${found.last}.` : "."}
            </p>
          )}
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_84px] gap-2.5">
          <div>
            <label className="label" htmlFor="ap-name">Full name</label>
            <input id="ap-name" className="input h-[50px] text-base" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div>
            <label className="label" htmlFor="ap-age">Age</label>
            <input id="ap-age" className="input h-[50px] text-base" type="number" inputMode="numeric" min={0} max={130} value={age} onChange={(e) => setAge(e.target.value)} />
          </div>
        </div>

        <fieldset>
          <legend className="label">Gender</legend>
          <div className="grid grid-cols-3 gap-1.5" role="radiogroup">
            {GENDERS.map((g) => (
              <button key={g} type="button" role="radio" aria-checked={gender === g} onClick={() => setGender(gender === g ? "" : g)}
                className={`h-[46px] rounded-xl border text-sm font-semibold capitalize ${gender === g ? on : off}`}>{g}</button>
            ))}
          </div>
        </fieldset>

        <div>
          <label className="label" htmlFor="ap-email">Email {!video && <span className="font-normal text-slate-400">(optional)</span>}</label>
          <input id="ap-email" className="input h-[50px] text-base" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required={video} placeholder="patient@example.com" />
          {video && <p className="hint">The Meet link and calendar invite are sent here.</p>}
        </div>

        {types.length > 1 && (
          <div>
            <div className="label">Consultation</div>
            <div className="flex flex-wrap gap-1.5">
              {types.map((t) => (
                <button key={t.id} type="button" aria-pressed={typeId === t.id} onClick={() => setTypeId(t.id)}
                  className={`min-h-[44px] rounded-xl border px-3.5 text-left text-sm ${typeId === t.id ? on : off}`}>
                  <span className="font-semibold">{t.name}</span> <span className="text-slate-500">· {t.minutes} min · {t.priceLabel}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <div className="label">Concern <span className="font-normal text-slate-400">(optional)</span></div>
          <div className="flex flex-wrap gap-1.5">
            {CONCERNS.map((c) => {
              const sel = concerns.includes(c);
              return (
                <button key={c} type="button" aria-pressed={sel} onClick={() => setConcerns(sel ? concerns.filter((x) => x !== c) : [...concerns, c])}
                  className={`min-h-[40px] rounded-xl border px-3 text-[13px] font-semibold ${sel ? on : off}`}>{c}</button>
              );
            })}
          </div>
          <label htmlFor="ap-note" className="sr-only">Note</label>
          <input id="ap-note" className="input mt-2 text-[15px]" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note for the doctor (optional)" />
        </div>

        <div>
          <div className="label">When</div>
          <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1">
            {days.map((d, i) => (
              <button key={d} type="button" aria-pressed={day === d} onClick={() => { setDay(d); setWhen(i === 0 && !video ? "next" : ""); }}
                className={`min-h-[40px] shrink-0 rounded-xl border px-3 text-[13px] font-semibold ${day === d ? "border-brand-600 bg-brand-600 text-white" : off}`}>
                {i === 0 ? "Today" : i === 1 ? "Tomorrow" : formatInTimeZone(new Date(`${d}T12:00:00Z`), "UTC", "EEE d")}
              </button>
            ))}
          </div>
          <div className="no-scrollbar -mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1">
            {!video && isToday && (
              <button type="button" aria-pressed={when === "next"} onClick={() => setWhen("next")}
                className={`flex min-h-[56px] shrink-0 flex-col items-center justify-center rounded-xl border px-3.5 ${when === "next" ? on : off}`}>
                <span className="text-sm font-semibold">Next in line</span>
                <span className="text-[11px] text-slate-500">Walk-in</span>
              </button>
            )}
            {slots === null
              ? Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-14 w-[92px] shrink-0 animate-pulse rounded-xl bg-slate-100" />)
              : slots.map((s) => (
                  <button key={s} type="button" aria-pressed={when === s} onClick={() => setWhen(s)}
                    className={`min-h-[56px] min-w-[92px] shrink-0 rounded-xl border px-3 text-sm font-semibold ${when === s ? on : off}`}>
                    {formatInTimeZone(new Date(s), tz, "h:mm a")}
                  </button>
                ))}
            {slots !== null && slots.length === 0 && (video || !isToday) && <p className="py-4 text-sm text-slate-500">No free times on this day.</p>}
          </div>
        </div>

        <div>
          <div className="label">Payment{type ? ` · ${type.priceLabel}` : ""}</div>
          <div className="space-y-1.5" role="radiogroup">
            {payOpts.map((p) => (
              <button key={p.v} type="button" role="radio" aria-checked={pay === p.v} onClick={() => setPay(p.v)}
                className={`flex min-h-[56px] w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left ${pay === p.v ? on : off}`}>
                <span className={`h-[18px] w-[18px] shrink-0 rounded-full border-2 bg-white ${pay === p.v ? "border-[6px] border-brand-600" : "border-slate-300"}`} />
                <span>
                  <span className="block text-sm font-semibold">{p.label}</span>
                  <span className="block text-xs text-slate-500">{p.sub}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
        {err && <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{err}</p>}
      </div>

      <div className="above-tabbar fixed inset-x-0 z-20 border-t border-slate-200 bg-white px-4 pb-3 pt-3 lg:left-auto lg:right-8 lg:w-[400px] lg:rounded-t-2xl lg:border-x">
        <button className="btn-primary min-h-[54px] w-full rounded-[14px] text-base" disabled={busy || !when}>
          {busy ? <><Spinner /> Adding…</> : cta}
        </button>
        <p className="mt-1.5 text-center text-xs text-slate-500">
          {video ? "The patient and doctor get the Meet link and calendar invite" : "They get a token number in the queue"}
        </p>
      </div>
    </form>
  );
}

function fullPhone(raw: string) {
  const t = raw.trim();
  if (t.startsWith("+")) return t;
  const digits = t.replace(/\D/g, "").replace(/^0+/, "");
  return digits.length === 10 ? `+91${digits}` : t;
}
