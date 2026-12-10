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
        theme: { color: "#0e8a6b" },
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

  return (
    <div className="space-y-6">
      {/* 1. Consultation type */}
      <div>
        <h3 className="mb-2 text-sm font-semibold text-slate-700">Consultation</h3>
        <div className="grid gap-2">
          {types.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => { setTypeId(t.id); setStep("time"); }}
              className={`rounded-xl border p-3 text-left transition ${t.id === typeId ? "border-brand-500 bg-brand-50 ring-2 ring-brand-100" : "border-slate-200 bg-white hover:border-slate-300"}`}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium">{t.name}</span>
                <span className="text-sm font-semibold text-brand-700">{describePrice(t, formatINR)}</span>
              </div>
              {t.description && <p className="mt-0.5 text-sm text-slate-500">{t.description}</p>}
            </button>
          ))}
        </div>
        {type.pricing_mode === "per_minute" && (
          <div className="mt-3">
            <label className="label">How long do you need?</label>
            <div className="flex flex-wrap gap-2">
              {minuteOptions(type).map((m) => (
                <button key={m} type="button" onClick={() => setMinutes(m)}
                  className={`rounded-lg border px-3 py-1.5 text-sm ${m === minutes ? "border-brand-500 bg-brand-600 text-white" : "border-slate-300 bg-white hover:bg-slate-50"}`}>
                  {m} min · {formatINR(type.per_minute_paise! * m)}
                </button>
              ))}
            </div>
            <p className="hint">Paid in advance for the minutes you choose.</p>
          </div>
        )}
      </div>

      {step === "time" && (
        <>
          {/* 2. Date */}
          <div>
            <h3 className="mb-2 text-sm font-semibold text-slate-700">Date</h3>
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2">
              {days.map((d) => {
                const dt = new Date(`${d}T12:00:00Z`);
                return (
                  <button key={d} type="button" onClick={() => setDate(d)}
                    className={`flex min-w-[64px] flex-col items-center rounded-xl border px-2 py-2 text-sm ${d === date ? "border-brand-500 bg-brand-600 text-white" : "border-slate-200 bg-white hover:border-slate-300"}`}>
                    <span className="text-xs opacity-80">{formatInTimeZone(dt, "UTC", "EEE")}</span>
                    <span className="text-lg font-semibold leading-tight">{formatInTimeZone(dt, "UTC", "d")}</span>
                    <span className="text-xs opacity-80">{formatInTimeZone(dt, "UTC", "MMM")}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Time */}
          <div>
            <h3 className="mb-2 text-sm font-semibold text-slate-700">
              Time <span className="font-normal text-slate-400">({tz.replace("_", " ")})</span>
            </h3>
            {loadErr && <p className="text-sm text-red-600">{loadErr}</p>}
            {slots === null ? (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-10 animate-pulse rounded-lg bg-slate-100" />)}</div>
            ) : slots.length === 0 ? (
              <p className="rounded-lg bg-slate-50 p-4 text-center text-sm text-slate-500">No times left on this day. Try another date.</p>
            ) : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {slots.map((s) => (
                  <button key={s} type="button" onClick={() => setSlot(s)}
                    className={`rounded-lg border py-2 text-sm font-medium ${s === slot ? "border-brand-500 bg-brand-600 text-white" : "border-slate-200 bg-white hover:border-brand-500"}`}>
                    {formatInTimeZone(new Date(s), tz, "h:mm a")}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button type="button" className="btn-primary w-full py-3" disabled={!slot} onClick={() => setStep("details")}>
            {slot ? `Continue · ${formatInTimeZone(new Date(slot), tz, "EEE d MMM, h:mm a")}` : "Pick a time"}
          </button>
        </>
      )}

      {step === "details" && slot && (
        <form onSubmit={pay} className="space-y-4">
          <div className="flex items-center justify-between rounded-xl bg-slate-50 p-3 text-sm">
            <div>
              <div className="font-medium">{formatInTimeZone(new Date(slot), tz, "EEEE d MMM, h:mm a")}</div>
              <div className="text-slate-500">{type.name} · {price.minutes} min</div>
            </div>
            <button type="button" className="link text-sm" onClick={() => setStep("time")}>Change</button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="label">Patient&apos;s full name</label>
              <input className="input" value={form.fullName} onChange={set("fullName")} required autoComplete="name" />
            </div>
            <div>
              <label className="label">Email</label>
              <input className="input" type="email" value={form.email} onChange={set("email")} required autoComplete="email" />
              <p className="hint">The video call link is sent here.</p>
            </div>
            <div>
              <label className="label">Mobile number</label>
              <input className="input" type="tel" value={form.phone} onChange={set("phone")} required autoComplete="tel" placeholder="+91 98xxxxxxxx" />
            </div>
            <div>
              <label className="label">Age</label>
              <input className="input" type="number" min={0} max={130} value={form.age} onChange={set("age")} />
            </div>
            <div>
              <label className="label">Gender</label>
              <select className="input" value={form.gender} onChange={set("gender")}>
                <option value="">Select</option>
                <option value="female">Female</option>
                <option value="male">Male</option>
                <option value="other">Other</option>
                <option value="undisclosed">Prefer not to say</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="label">Reason for consultation <span className="font-normal text-slate-400">(optional)</span></label>
              <textarea className="input" rows={3} value={form.reason} onChange={set("reason")} placeholder="Briefly describe your symptoms or what you'd like to discuss" />
            </div>
          </div>
          <label className="flex items-start gap-2 text-sm text-slate-600">
            <input type="checkbox" className="mt-1" checked={form.consent} onChange={set("consent")} />
            <span>
              I consent to an online (video) consultation with {doctor.full_name} and to my details being shared with the doctor for this purpose.
              I understand this is not for emergencies; in an emergency I will call 112 or visit the nearest hospital.
            </span>
          </label>
          {err && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
          <button className="btn-primary w-full py-3 text-base" disabled={busy}>
            {busy ? (
              <>
                <Spinner /> {busyLabel}
              </>
            ) : price.amountPaise === 0 ? "Confirm booking" : `Pay ${formatINR(price.amountPaise)}`}
          </button>
          <p className="text-center text-xs text-slate-400">Secure payment by Razorpay · UPI, cards, net banking</p>
        </form>
      )}
    </div>
  );
}
