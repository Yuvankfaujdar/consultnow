"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { formatInTimeZone } from "date-fns-tz";
import { addDays, todayIn } from "@/lib/slots";
import { formatINR } from "@/lib/money";
import { minuteOptions, quote, describePrice, type ConsultationType } from "@/lib/pricing";
import { Spinner } from "@/components/Spinner";
import { startNavProgress } from "@/components/NavProgress";

type Props = {
  doctor: { id: string; full_name: string; timezone: string; booking_window_days: number };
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
  const [slots, setSlots] = useState<string[] | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [step, setStep] = useState<"time" | "details">("time");
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState("Opening payment…");
  const [err, setErr] = useState("");
  const [showAllTypes, setShowAllTypes] = useState(false);
  const [form, setForm] = useState({ fullName: "", email: "", phone: "", age: "", gender: "", reason: "", consent: false });

  useEffect(() => {
    if (type) setMinutes(minuteOptions(type)[0]);
  }, [typeId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!type) return;
    let cancelled = false;
    setSlots(null);
    setSlot(null);
    setLoadErr("");
    const q = new URLSearchParams({ doctor: doctor.id, type: type.id, date });
    if (type.pricing_mode === "per_minute" && minutes) q.set("minutes", String(minutes));
    fetch(`/api/public/slots?${q}`)
      .then((r) => r.json())
      .then((j) => {
        if (cancelled) return;
        if (j.error) setLoadErr(j.error);
        setSlots(j.slots ?? []);
      })
      .catch(() => !cancelled && setLoadErr("Couldn't load times. Check your connection."));
    return () => {
      cancelled = true;
    };
  }, [doctor.id, type, date, minutes]);

  if (!type) return <p className="text-sm text-slate-500">Online consultations are not open yet.</p>;
  const price = quote(type, minutes);

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    if (!slot || !type) return;
    setErr("");
    if (!form.consent) return setErr("Please tick the consent box to continue");
    setBusyLabel("Holding your slot…");
    setBusy(true);
    try {
      const res = await fetch("/api/public/book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          doctorId: doctor.id,
          typeId: type.id,
          startsAt: slot,
          minutes: type.pricing_mode === "per_minute" ? minutes : undefined,
          patient: {
            fullName: form.fullName,
            email: form.email,
            phone: form.phone,
            age: form.age ? Number(form.age) : undefined,
            gender: form.gender || undefined,
          },
          reason: form.reason,
          consent: form.consent,
        }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Could not book");
      if (j.free) {
        startNavProgress();
        return router.push(`/b/${j.token}`);
      }

      if (!(await loadRazorpay()) || !window.Razorpay) throw new Error("Couldn't load the payment window. Check your connection.");
      setBusyLabel("Opening payment…");
      const c = j.checkout;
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
          router.push(`/b/${j.token}`);
        },
        modal: {
          ondismiss: () => {
            setBusy(false);
            setErr("Payment was not completed. Your slot is held for 15 minutes. Tap Pay to try again.");
          },
        },
      });
      rzp.on("payment.failed", () => setErr("Payment failed. You can try again with another method."));
      rzp.open();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });

  const chipOn = "border-brand-600 bg-brand-600 text-white";
  const chipOff = "border-slate-200 bg-white text-ink hover:border-slate-400";
  const shownTypes = showAllTypes || types.length <= 5 ? types : types.slice(0, 4);
  const hour = (iso: string) => Number(formatInTimeZone(new Date(iso), tz, "H"));
  const groups = slots
    ? ([
        ["Morning", slots.filter((x) => hour(x) < 12)],
        ["Afternoon", slots.filter((x) => hour(x) >= 12 && hour(x) < 17)],
        ["Evening", slots.filter((x) => hour(x) >= 17)],
      ] as const).filter(([, l]) => l.length > 0)
    : [];
  const priceNote =
    type.pricing_mode === "per_minute"
      ? `· ${formatINR(type.per_minute_paise ?? 0)}/min × ${price.minutes}`
      : `· ${price.minutes} min`;
  const monthLabel = formatInTimeZone(new Date(`${date}T12:00:00Z`), "UTC", "MMMM");
  const tzLabel = tz === "Asia/Kolkata" ? "India time" : tz.replace("_", " ");

  return (
    <div>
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
              onClick={() => { setTypeId(t.id); setStep("time"); }}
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
                onClick={() => { setTypeId(t.id); setStep("time"); }}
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

      {step === "time" && (
        <>
          {/* 2. Date */}
          <div className="mb-2.5 mt-6 text-[13px] font-semibold">{monthLabel}</div>
          <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {days.map((d) => {
              const dt = new Date(`${d}T12:00:00Z`);
              return (
                <button key={d} type="button" onClick={() => setDate(d)} aria-pressed={d === date}
                  className={`flex min-w-[52px] flex-col items-center gap-0.5 rounded-[14px] border px-1.5 py-2.5 ${d === date ? chipOn : chipOff}`}>
                  <span className="text-xs opacity-75">{formatInTimeZone(dt, "UTC", "EEE")}</span>
                  <span className="text-[17px] font-semibold leading-tight">{formatInTimeZone(dt, "UTC", "d")}</span>
                </button>
              );
            })}
          </div>

          {/* 3. Time */}
          {loadErr && <p className="mt-4 text-sm text-red-600">{loadErr}</p>}
          {slots === null ? (
            <div className="mt-6 grid grid-cols-4 gap-1.5">{Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-11 animate-pulse rounded-xl bg-slate-100" />)}</div>
          ) : slots.length === 0 ? (
            <p className="mt-6 rounded-2xl bg-slate-50 p-5 text-center text-sm text-slate-500">No times left on this day. Try another date.</p>
          ) : (
            groups.map(([label, list], gi) => (
              <div key={label}>
                <div className="mb-2.5 mt-5 flex items-baseline justify-between">
                  <span className="text-[13px] font-semibold">{label}</span>
                  {gi === 0 && <span className="text-xs text-slate-500">{tzLabel}</span>}
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {list.map((x) => (
                    <button key={x} type="button" onClick={() => setSlot(x)} aria-pressed={x === slot}
                      className={`min-h-[44px] rounded-xl border text-sm font-medium ${x === slot ? chipOn : chipOff}`}>
                      {formatInTimeZone(new Date(x), tz, "h:mm")}
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}

          <button type="button" className="btn-primary mt-6 w-full rounded-[14px] py-4 text-base" disabled={!slot} onClick={() => setStep("details")}>
            {slot ? "Continue" : "Pick a time"}
          </button>
          <p className="mt-3 text-center text-[13px] text-slate-500">
            {slot ? `${formatInTimeZone(new Date(slot), tz, "EEE d MMM · h:mm a")} · ${price.minutes} min` : "Times shown are open right now."}
          </p>
        </>
      )}

      {step === "details" && slot && (
        <form onSubmit={pay} className="mt-6 space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 p-4 text-sm">
            <div>
              <div className="font-semibold">{formatInTimeZone(new Date(slot), tz, "EEEE d MMM, h:mm a")}</div>
              <div className="text-slate-500">{type.name} · {price.minutes} min</div>
            </div>
            <button type="button" className="link text-sm" onClick={() => setStep("time")}>Change</button>
          </div>
          <div className="grid gap-3.5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="label" htmlFor="bw-name">Patient&apos;s full name</label>
              <input id="bw-name" className="input" value={form.fullName} onChange={set("fullName")} required autoComplete="name" />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="bw-email">Email</label>
              <input id="bw-email" className="input" type="email" value={form.email} onChange={set("email")} required autoComplete="email" />
              <p className="hint">The video call link is sent here.</p>
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="bw-phone">Mobile number</label>
              <input id="bw-phone" className="input" type="tel" value={form.phone} onChange={set("phone")} required autoComplete="tel" placeholder="+91 98xxxxxxxx" />
            </div>
            <div>
              <label className="label" htmlFor="bw-age">Age</label>
              <input id="bw-age" className="input" type="number" min={0} max={130} value={form.age} onChange={set("age")} />
            </div>
            <div>
              <label className="label" htmlFor="bw-gender">Gender</label>
              <select id="bw-gender" className="input" value={form.gender} onChange={set("gender")}>
                <option value="">Select</option>
                <option value="female">Female</option>
                <option value="male">Male</option>
                <option value="other">Other</option>
                <option value="undisclosed">Prefer not to say</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="bw-reason">Reason for consultation <span className="font-normal text-slate-400">(optional)</span></label>
              <textarea id="bw-reason" className="input" rows={3} value={form.reason} onChange={set("reason")} placeholder="Briefly describe your symptoms or what you'd like to discuss" />
            </div>
          </div>
          <label className="flex items-start gap-2.5 text-[13px] leading-relaxed text-slate-600">
            <input type="checkbox" className="mt-1 h-4 w-4 accent-brand-600" checked={form.consent} onChange={set("consent")} />
            <span>
              I consent to an online (video) consultation with {doctor.full_name} and to my details being shared with the doctor for this purpose.
              I understand this is not for emergencies; in an emergency I will call 112 or visit the nearest hospital.
            </span>
          </label>
          {err && <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{err}</p>}
          <button className="btn-primary w-full rounded-[14px] py-4 text-base" disabled={busy}>
            {busy ? (
              <>
                <Spinner /> {busyLabel}
              </>
            ) : price.amountPaise === 0 ? "Confirm booking" : `Pay ${formatINR(price.amountPaise)}`}
          </button>
          <p className="text-center text-xs text-slate-500">Secure payment by Razorpay · UPI, cards, net banking</p>
          <p className="text-center text-xs text-slate-500">
            By continuing you agree to the <a href="/terms" target="_blank" className="underline">terms</a> and{" "}
            <a href="/refund-policy" target="_blank" className="underline">refund policy</a>.
          </p>
        </form>
      )}
    </div>
  );
}
