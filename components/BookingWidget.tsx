"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { formatInTimeZone } from "date-fns-tz";
import { addDays, todayIn } from "@/lib/slots";
import { formatINR } from "@/lib/money";
import { minuteOptions, quote, describePrice, type ConsultationType } from "@/lib/pricing";
import { PatientPhotos, type PatientPhoto } from "@/components/PatientPhotos";
import { Spinner } from "@/components/Spinner";
import { startNavProgress } from "@/components/NavProgress";
import { anonymousId, paymentErrorCode, track } from "@/lib/track";

type Props = {
  doctor: { id: string; slug: string; full_name: string; timezone: string; booking_window_days: number };
  types: ConsultationType[];
  platformName: string;
};

declare global {
  interface Window {
    Razorpay?: new (opts: Record<string, unknown>) => { open: () => void; on: (e: string, cb: (r: unknown) => void) => void };
  }
}

function loadRazorpay() {
  return new Promise<boolean>((resolve) => {
    if (window.Razorpay) return resolve(true);
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

type Held = {
  /** The details this hold was made with. */
  key: string;
  slot: string;
  at: number;
  token: string;
  free: boolean;
  checkout: { key: string; orderId: string; amount: number; description: string; prefill: Record<string, string> };
};
/** The server holds an unpaid slot for 5 minutes; stop reusing the hold a little before that. */
const HOLD_REUSE_MS = 4.5 * 60_000;

type Period = "Morning" | "Afternoon" | "Evening";
const PERIODS: Period[] = ["Morning", "Afternoon", "Evening"];

/** Quick picks for the reason, tuned for a dermatology practice. */
const CONCERNS = ["Acne", "Hair fall", "Pigmentation", "Rash or itching", "Eczema or psoriasis", "Fungal infection", "Skin allergy", "Follow-up"];

/** Indian 10-digit numbers get +91; anything with a country code is kept as typed. */
function fullPhone(raw: string) {
  const t = raw.trim();
  if (t.startsWith("+")) return t;
  const digits = t.replace(/\D/g, "").replace(/^0+/, "");
  return digits.length === 10 ? `+91${digits}` : t;
}

/** Pinned to the bottom of the screen while the booking card is in view. */
function StickyBar({ children, column }: { children: React.ReactNode; column?: boolean }) {
  return (
    <div
      className={`sticky bottom-0 z-10 -mx-5 -mb-5 mt-6 border-t border-slate-200 bg-white px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 sm:-mx-7 sm:-mb-7 sm:px-7 sm:rounded-b-[24px] ${column ? "flex flex-col gap-2" : "flex items-center gap-3.5"}`}
    >
      {children}
    </div>
  );
}

export function BookingWidget({ doctor, types, platformName }: Props) {
  const router = useRouter();
  const tz = doctor.timezone;
  const [typeId, setTypeId] = useState(types[0]?.id ?? "");
  const type = types.find((t) => t.id === typeId);
  const [minutes, setMinutes] = useState<number | undefined>(type ? minuteOptions(type)[0] : undefined);
  const days = useMemo(() => {
    const today = todayIn(tz);
    return Array.from({ length: Math.min(doctor.booking_window_days + 1, 60) }, (_, i) => addDays(today, i));
  }, [tz, doctor.booking_window_days]);
  const [date, setDate] = useState(days[0]);
  /** Dates with free times, for the consultation and length in `key`. */
  const [open, setOpen] = useState<{ key: string; dates: string[] } | null>(null);
  const openKey = `${typeId} ${minutes}`;
  const openDates = open?.key === openKey ? open.dates : null;
  const [slots, setSlots] = useState<string[] | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [step, setStep] = useState<"time" | "details">("time");
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState("Opening payment…");
  const [err, setErr] = useState("");
  const [showAllTypes, setShowAllTypes] = useState(false);
  const [form, setForm] = useState({ fullName: "", email: "", phone: "", age: "", gender: "", reason: "" });
  const [concerns, setConcerns] = useState<string[]>([]);
  const [period, setPeriod] = useState<Period | null>(null);
  const [photos, setPhotos] = useState<PatientPhoto[]>([]);
  const rootRef = useRef<HTMLDivElement>(null);
  const dateRef = useRef<HTMLButtonElement>(null);
  const moved = useRef(false);
  const held = useRef<Held | null>(null);
  const sentPhotos = useRef("");

  function goTo(next: "time" | "details") {
    moved.current = true;
    setErr("");
    setStep(next);
  }

  useEffect(() => {
    track("Doctor Page Viewed", { doctor_id: doctor.id, doctor_slug: doctor.slug, consultation_count: types.length });
  }, [doctor.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Each step opens at the top of the booking card, below the doctor's details.
  useEffect(() => {
    const card = rootRef.current?.parentElement;
    if (moved.current && card) window.scrollTo({ top: card.getBoundingClientRect().top + window.scrollY });
  }, [step]);

  useEffect(() => {
    if (type) setMinutes(minuteOptions(type)[0]);
  }, [typeId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Find the days with free times first, and move to the earliest one if the chosen day has none.
  useEffect(() => {
    if (!type) return;
    let cancelled = false;
    const show = (dates: string[]) => {
      if (cancelled) return;
      setOpen({ key: openKey, dates });
      setDate((d) => (dates.includes(d) ? d : dates[0] ?? days[0]));
    };
    const q = new URLSearchParams({ doctor: doctor.id, type: type.id });
    if (type.pricing_mode === "per_minute" && minutes) q.set("minutes", String(minutes));
    fetch(`/api/public/slots?${q}`)
      .then((r) => r.json())
      .then((j) => show(j.dates ? days.filter((d) => j.dates.includes(d)) : days))
      .catch(() => show(days)); // Leave every day open to tap; loading its times shows any error.
    return () => {
      cancelled = true;
    };
  }, [doctor.id, openKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the chosen day in view, as the first one with free times can be past the edge.
  useEffect(() => {
    const el = dateRef.current;
    const strip = el?.parentElement;
    if (!el || !strip) return;
    const a = el.getBoundingClientRect(), b = strip.getBoundingClientRect();
    if (a.left < b.left || a.right > b.right) strip.scrollLeft += a.left - b.left - (b.width - a.width) / 2;
  }, [date, step]);

  const ready = openDates !== null;
  useEffect(() => {
    if (!type) return;
    let cancelled = false;
    setSlots(null);
    setSlot(null);
    setLoadErr("");
    if (!ready) return;
    const q = new URLSearchParams({ doctor: doctor.id, type: type.id, date });
    if (type.pricing_mode === "per_minute" && minutes) q.set("minutes", String(minutes));
    fetch(`/api/public/slots?${q}`)
      .then((r) => r.json())
      .then((j) => {
        if (cancelled) return;
        if (j.error) setLoadErr(j.error);
        setSlots(j.slots ?? []);
        if (!j.error && !j.slots?.length) track("No Slots Shown", { doctor_id: doctor.id, days_ahead: days.indexOf(date) });
      })
      .catch(() => !cancelled && setLoadErr("Couldn't load times. Check your connection."));
    return () => {
      cancelled = true;
    };
  }, [doctor.id, type, date, minutes, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!type) return <p className="text-sm text-slate-500">Online consultations are not open yet.</p>;
  const price = quote(type, minutes);

  function pickType(t: ConsultationType) {
    if (t.id !== typeId) track("Consultation Selected", { doctor_id: doctor.id, consultation_type_id: t.id, pricing_mode: t.pricing_mode });
    setTypeId(t.id);
    setStep("time");
  }

  function pickSlot(x: string) {
    setSlot(x);
    track("Slot Selected", {
      doctor_id: doctor.id,
      days_ahead: days.indexOf(date),
      time_of_day: activePeriod.toLowerCase(),
      minutes: price.minutes,
      amount: price.amountPaise / 100,
    });
  }

  /** Holds the slot, or picks up the hold from an earlier tap on Pay. */
  async function holdSlot(details: { typeId: string; startsAt: string } & Record<string, unknown>): Promise<Held> {
    const key = JSON.stringify(details);
    const slotKey = `${details.typeId} ${details.startsAt}`;
    const h = held.current;
    // A free booking is already confirmed, so tapping again must not book the same slot twice.
    if (h && (h.free ? h.slot === slotKey : h.key === key && Date.now() - h.at < HOLD_REUSE_MS)) return h;
    const at = Date.now();
    const res = await fetch("/api/public/book", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...details, replaces: h?.token, deviceId: await anonymousId() }),
    });
    const j = await res.json();
    if (!res.ok) throw new Error(j.error ?? "Could not book");
    sentPhotos.current = "";
    return (held.current = { key, slot: slotKey, at, token: j.token, free: j.free, checkout: j.checkout });
  }

  async function sendPhotos(token: string) {
    const ids = photos.map((p) => p.id).join();
    if (ids === sentPhotos.current) return;
    const fd = new FormData();
    fd.set("token", token);
    photos.forEach((p, i) => fd.append("photo", p.blob, `${i + 1}.jpg`));
    const res = await fetch("/api/public/photos", { method: "POST", body: fd }).catch(() => null);
    if (!res?.ok) {
      const why = await res?.json().then((j) => j.error).catch(() => null);
      throw new Error(`${String(why ?? "Couldn't add your photos").replace(/\.$/, "")}. Try again, or remove the photos to continue without them.`);
    }
    sentPhotos.current = ids;
  }

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    if (!slot || !type) return;
    setErr("");
    setBusyLabel("Holding your slot…");
    setBusy(true);
    let stage = "hold";
    const paying = { doctor_id: doctor.id, amount: price.amountPaise / 100, via: "booking_page" };
    try {
      const h = await holdSlot({
        doctorId: doctor.id,
        typeId: type.id,
        startsAt: slot,
        minutes: type.pricing_mode === "per_minute" ? minutes : undefined,
        patient: {
          fullName: form.fullName,
          email: form.email,
          phone: fullPhone(form.phone),
          age: form.age ? Number(form.age) : undefined,
          gender: form.gender || undefined,
        },
        reason: [concerns.join(", "), form.reason.trim()].filter(Boolean).join(". "),
        consent: true, // agreed by tapping Pay, as the line under it says
      });
      if (photos.length || sentPhotos.current) {
        stage = "photos";
        setBusyLabel("Adding your photos…");
        await sendPhotos(h.token);
      }
      if (h.free) {
        startNavProgress();
        return router.push(`/b/${h.token}`);
      }

      stage = "payment_window";
      if (!(await loadRazorpay()) || !window.Razorpay) throw new Error("Couldn't load the payment window. Check your connection.");
      setBusyLabel("Opening payment…");
      const c = h.checkout;
      const rzp = new window.Razorpay({
        key: c.key,
        order_id: c.orderId,
        amount: c.amount,
        currency: "INR",
        name: platformName,
        description: c.description,
        prefill: c.prefill,
        theme: { color: "#0E7C66" },
        handler: async (r: Record<string, string>) => {
          setBusyLabel("Confirming payment…");
          setBusy(true);
          startNavProgress();
          await fetch("/api/public/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(r) }).catch(() => null);
          router.push(`/b/${h.token}`);
        },
        modal: {
          ondismiss: () => {
            track("Payment Dismissed", paying);
            setBusy(false);
            setErr("Payment was not completed. Your slot is held for 5 minutes. Tap Pay to try again.");
          },
        },
      });
      rzp.on("payment.failed", (r) => {
        track("Payment Failed", { ...paying, error_code: paymentErrorCode(r) });
        setErr("Payment failed. You can try again with another method.");
      });
      track("Payment Opened", paying);
      rzp.open();
    } catch (e) {
      track("Booking Error Shown", { doctor_id: doctor.id, stage });
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });

  const chipOn = "border-brand-600 bg-brand-600 text-white";
  const chipOff = "border-slate-200 bg-white text-ink hover:border-slate-400";
  const softOn = "border-brand-600 bg-brand-50 text-brand-700 ring-1 ring-brand-600";
  const shownTypes = showAllTypes || types.length <= 5 ? types : types.slice(0, 4);
  const hour = (iso: string) => Number(formatInTimeZone(new Date(iso), tz, "H"));
  const byPeriod: Record<Period, string[]> = { Morning: [], Afternoon: [], Evening: [] };
  for (const x of slots ?? []) byPeriod[hour(x) < 12 ? "Morning" : hour(x) < 17 ? "Afternoon" : "Evening"].push(x);
  const activePeriod: Period = period && byPeriod[period].length ? period : PERIODS.find((p) => byPeriod[p].length) ?? "Morning";
  const shown = byPeriod[activePeriod];
  const priceNote =
    type.pricing_mode === "per_minute"
      ? `· ${formatINR(type.per_minute_paise ?? 0)}/min × ${price.minutes}`
      : `· ${price.minutes} min`;
  const monthLabel = formatInTimeZone(new Date(`${date}T12:00:00Z`), "UTC", "MMMM");
  const tzLabel = tz === "Asia/Kolkata" ? "India time" : tz.replace("_", " ");

  return (
    <div ref={rootRef}>
      {step === "time" && (
        <>
          <div className="flex items-baseline gap-1.5">
            <span className="text-[26px] font-semibold tracking-[-0.02em]">{formatINR(price.amountPaise)}</span>
            <span className="text-[15px] text-slate-500">{priceNote}</span>
          </div>

          {/* 1. Consultation type */}
          {types.length > 1 && types.length <= 2 ? (
            <div className="mt-5 grid grid-cols-2 gap-1.5 rounded-[14px] bg-slate-100 p-1" role="radiogroup" aria-label="Consultation type">
              {types.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={t.id === typeId}
                  onClick={() => pickType(t)}
                  className={`rounded-[11px] px-2 py-2.5 text-sm font-semibold transition ${t.id === typeId ? "bg-white text-ink shadow-[0_1px_3px_rgba(0,0,0,0.12)]" : "text-slate-500"}`}
                >
                  {t.name}
                </button>
              ))}
            </div>
          ) : types.length > 2 ? (
            <div className="mt-5">
              <div className="mb-2 text-[13px] font-semibold">Consultation</div>
              <div className="flex flex-col gap-2" role="radiogroup" aria-label="Consultation type">
                {shownTypes.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={t.id === typeId}
                    onClick={() => pickType(t)}
                    className={`flex items-start justify-between gap-3 rounded-[14px] border p-3.5 text-left transition ${t.id === typeId ? "border-brand-600 bg-brand-50 ring-1 ring-brand-600" : "border-slate-200 bg-white hover:border-slate-400"}`}
                  >
                    <span className="min-w-0">
                      <span className="block font-semibold">{t.name}</span>
                      {t.description && <span className="mt-0.5 block text-[13px] leading-snug text-slate-500">{t.description}</span>}
                    </span>
                    <span className="shrink-0 text-sm font-semibold">{describePrice(t, formatINR)}</span>
                  </button>
                ))}
              </div>
              {!showAllTypes && types.length > 5 && (
                <button type="button" onClick={() => setShowAllTypes(true)} className="mt-2.5 text-sm font-semibold underline">
                  Show {types.length - 4} more
                </button>
              )}
            </div>
          ) : type.description ? (
            <p className="mt-2 text-sm text-slate-500">{type.name} · {type.description}</p>
          ) : null}

          {type.pricing_mode === "per_minute" && (
            <div className="mt-5">
              <div className="mb-2 text-[13px] font-semibold">How long?</div>
              <div className="flex flex-wrap gap-1.5">
                {minuteOptions(type).map((m) => (
                  <button key={m} type="button" onClick={() => setMinutes(m)}
                    className={`min-h-[44px] rounded-xl border px-3.5 text-sm font-medium ${m === minutes ? chipOn : chipOff}`}>
                    {m} min
                  </button>
                ))}
              </div>
              <p className="hint">Paid in advance for the minutes you choose.</p>
            </div>
          )}
        </>
      )}

      {step === "time" && (
        <>
          {/* 2. Date */}
          <div className="mb-2.5 mt-6 text-[13px] font-semibold">{monthLabel}</div>
          <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {days.map((d) => {
              const dt = new Date(`${d}T12:00:00Z`);
              const none = openDates !== null && !openDates.includes(d);
              const on = d === date && openDates !== null && !none;
              return (
                <button key={d} ref={d === date ? dateRef : undefined} type="button" onClick={() => setDate(d)} aria-pressed={on} disabled={none}
                  className={`flex min-w-[52px] flex-col items-center gap-0.5 rounded-[14px] border px-1.5 py-2.5 ${on ? chipOn : none ? "border-transparent bg-transparent text-slate-400" : chipOff}`}>
                  <span className="text-xs opacity-75">{formatInTimeZone(dt, "UTC", "EEE")}</span>
                  <span className="text-[17px] font-semibold leading-tight">{formatInTimeZone(dt, "UTC", "d")}</span>
                </button>
              );
            })}
          </div>

          {/* 3. Time of day, then slots that scroll sideways */}
          {loadErr && <p className="mt-4 text-sm text-red-600">{loadErr}</p>}
          {slots === null ? (
            <>
              <div className="mt-5 grid grid-cols-3 gap-2">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-14 animate-pulse rounded-[14px] bg-slate-100" />)}</div>
              <div className="mt-3.5 flex gap-2 overflow-hidden">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-12 w-[84px] shrink-0 animate-pulse rounded-xl bg-slate-100" />)}</div>
            </>
          ) : slots.length === 0 ? (
            <p className="mt-6 rounded-2xl bg-slate-50 p-5 text-center text-sm text-slate-500">{openDates?.length ? "No times left on this day. Try another date." : "No times are open for booking right now. Please check again later."}</p>
          ) : (
            <>
              <div className="mt-5 grid grid-cols-3 gap-2" role="tablist" aria-label="Time of day">
                {PERIODS.map((p) => {
                  const n = byPeriod[p].length;
                  const on = p === activePeriod;
                  return (
                    <button key={p} type="button" role="tab" aria-selected={on} disabled={n === 0} onClick={() => setPeriod(p)}
                      className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-[14px] border transition ${on ? "border-brand-600 bg-brand-50 text-brand-700 ring-1 ring-brand-600" : n === 0 ? "border-slate-200 bg-white text-slate-400" : "border-slate-200 bg-white text-ink hover:border-slate-400"}`}>
                      <span className="text-sm font-semibold">{p}</span>
                      <span className="text-xs opacity-75">{n ? `${n} slot${n > 1 ? "s" : ""}` : "Full"}</span>
                    </button>
                  );
                })}
              </div>
              <div className={`no-scrollbar -mx-5 mt-3.5 grid auto-cols-[84px] grid-flow-col gap-2 overflow-x-auto px-5 pb-1 sm:-mx-7 sm:px-7 ${shown.length > 4 ? "grid-rows-2" : "grid-rows-1"}`}>
                {shown.map((x) => (
                  <button key={x} type="button" onClick={() => pickSlot(x)} aria-pressed={x === slot}
                    className={`h-12 rounded-xl border text-[15px] font-semibold ${x === slot ? chipOn : chipOff}`}>
                    {formatInTimeZone(new Date(x), tz, "h:mm")}
                  </button>
                ))}
              </div>
              <p className="mt-2.5 text-xs text-slate-500">
                {shown.length > 8 ? "Swipe for more times · " : ""}{price.minutes} min each · {tzLabel}
              </p>
            </>
          )}

          <StickyBar>
            <div className="min-w-0 flex-1">
              <div className="text-lg font-bold">{formatINR(price.amountPaise)}</div>
              <div className="truncate text-xs text-slate-500">
                {slot ? formatInTimeZone(new Date(slot), tz, "EEE d MMM · h:mm a") : `${type.name} · pick a time`}
              </div>
            </div>
            <button type="button" className="btn-primary min-h-[52px] rounded-[14px] px-7 text-base" disabled={!slot} onClick={() => { goTo("details"); track("Details Step Viewed", { doctor_id: doctor.id, minutes: price.minutes, amount: price.amountPaise / 100 }); }}>
              {slot ? "Continue" : "Pick a time"}
            </button>
          </StickyBar>
        </>
      )}

      {step === "details" && slot && (
        <form onSubmit={pay}>
          <div className="sticky top-0 z-10 -mx-5 -mt-5 flex items-center gap-1 border-b border-slate-200 bg-white py-2 pl-2 pr-3 sm:-mx-7 sm:-mt-7 sm:rounded-t-[24px] sm:pl-4 sm:pr-5">
            <button type="button" aria-label="Back to times" disabled={busy} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-brand-600" onClick={() => goTo("time")}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
            </button>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[15px] font-semibold">{formatInTimeZone(new Date(slot), tz, "EEE d MMM · h:mm a")}</div>
              <div className="truncate text-xs text-slate-500">{type.name} · {price.minutes} min · {doctor.full_name}</div>
            </div>
            <button type="button" disabled={busy} className="min-h-[44px] shrink-0 px-2 text-[13px] font-semibold text-brand-600" onClick={() => goTo("time")}>Change</button>
          </div>

          <h3 className="mt-5 text-[22px] font-semibold tracking-[-0.02em]">Who is the patient?</h3>
          <p className="mb-4 mt-0.5 text-[13px] text-slate-500">Your doctor and their clinic staff can see these details.</p>

          <div className="space-y-4">
            <div>
              <label className="label" htmlFor="bw-name">Full name</label>
              <input id="bw-name" className="input h-[50px] text-base" value={form.fullName} onChange={set("fullName")} required autoComplete="name" />
            </div>
            <div>
              <label className="label" htmlFor="bw-phone">Mobile number</label>
              <div className="flex h-[50px] overflow-hidden rounded-xl border border-slate-200 bg-white focus-within:ring-2 focus-within:ring-brand-600">
                <span className="grid place-items-center border-r border-slate-100 px-3 text-base text-slate-500">+91</span>
                <input id="bw-phone" className="min-w-0 flex-1 border-0 bg-transparent px-3.5 text-base outline-none" type="tel" inputMode="numeric" value={form.phone} onChange={set("phone")} required autoComplete="tel-national" placeholder="98765 43210" />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="bw-email">Email</label>
              <input id="bw-email" className="input h-[50px] text-base" type="email" value={form.email} onChange={set("email")} required autoComplete="email" placeholder="you@example.com" />
              <p className="hint">Your Google Meet link is sent here.</p>
            </div>
            <div className="grid grid-cols-[96px_minmax(0,1fr)] items-end gap-3">
              <div>
                <label className="label" htmlFor="bw-age">Age</label>
                <input id="bw-age" className="input h-[50px] text-base" type="number" inputMode="numeric" min={0} max={130} value={form.age} onChange={set("age")} required />
              </div>
              <fieldset className="min-w-0">
                <legend className="label">Gender</legend>
                <div className="grid grid-cols-3 gap-1.5" role="radiogroup">
                  {(["female", "male", "other"] as const).map((g) => (
                    <button key={g} type="button" role="radio" aria-checked={form.gender === g}
                      onClick={() => setForm({ ...form, gender: form.gender === g ? "" : g })}
                      className={`h-[50px] rounded-xl border text-sm font-semibold capitalize ${form.gender === g ? softOn : chipOff}`}>
                      {g}
                    </button>
                  ))}
                </div>
              </fieldset>
            </div>
            <div>
              <div className="label">What&apos;s it about? <span className="font-normal text-slate-400">(optional)</span></div>
              <div className="flex flex-wrap gap-2">
                {CONCERNS.map((c) => {
                  const on = concerns.includes(c);
                  return (
                    <button key={c} type="button" aria-pressed={on}
                      onClick={() => setConcerns(on ? concerns.filter((x) => x !== c) : [...concerns, c])}
                      className={`min-h-[44px] rounded-xl border px-3.5 text-sm font-semibold ${on ? softOn : chipOff}`}>
                      {c}
                    </button>
                  );
                })}
              </div>
              <label htmlFor="bw-reason" className="sr-only">More details</label>
              <textarea id="bw-reason" className="input mt-2.5 resize-none text-[15px]" rows={2} value={form.reason} onChange={set("reason")} placeholder="Anything else the doctor should know" />
            </div>
            <PatientPhotos photos={photos} onChange={setPhotos} disabled={busy} />
            {err && <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{err}</p>}
          </div>

          <StickyBar column>
            <button className="btn-primary min-h-[54px] w-full rounded-[14px] text-base" disabled={busy}>
              {busy ? (
                <>
                  <Spinner /> {busyLabel}
                </>
              ) : price.amountPaise === 0 ? "Confirm booking" : `Pay ${formatINR(price.amountPaise)}`}
            </button>
            <p className="-mx-3 text-center text-[11.5px] text-slate-500">
              By {price.amountPaise === 0 ? "booking" : "paying"} you accept the <a href="/terms" target="_blank" className="underline">terms</a>. Emergency? Call 112.
            </p>
          </StickyBar>
        </form>
      )}
    </div>
  );
}
