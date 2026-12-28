"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  amountChoices, DAY_NAMES, daysText, defaultAmount, FOODS, FREQUENCIES, goesOnSkin, howLong, howToUse, itemTitle,
  patientWarnings, problems, takesFood, TIME_LABEL, TIMES, weeklyOnly, type Frequency, type RxContent, type RxItem,
} from "@/lib/prescription";
import type { Letterhead, Medicine, Template } from "@/lib/prescriptions";
import { PrescriptionView } from "@/components/PrescriptionView";
import { SignaturePad } from "@/components/SignaturePad";
import { Spinner } from "@/components/Spinner";
import { saveDraftAction, saveSignatureAction, saveTemplateAction, sendAction } from "./actions";

type Row = RxItem & { key: string };
const DAYS = [5, 7, 14, 28];
const FORMS = ["tablet", "capsule", "syrup", "cream", "ointment", "gel", "lotion", "shampoo", "solution", "face wash", "injection", "drops"];
const withKey = (i: RxItem): Row => ({ ...i, key: crypto.randomUUID() });

function newItem(m: Medicine): RxItem {
  const weekly = /once a week/i.test(m.caution);
  return {
    name: m.name, form: m.form, strength: m.strengths.length === 1 ? m.strengths[0] : "", brands: m.brands, caution: m.caution,
    amount: defaultAmount(m.form), where: "", frequency: weekly ? "weekly" : "daily", weekday: null, times: [],
    food: /after food/i.test(m.caution) ? "after" : "any", days: null, onlyIf: "", extra: "",
  };
}

export function Editor(p: {
  bookingId: string;
  initial: RxContent;
  replaces: string | null;
  today: string;
  medicines: Medicine[];
  templates: Template[];
  letterhead: Letterhead | null;
  videoNotice: "first" | "later" | null;
  patientName: string;
}) {
  const router = useRouter();
  const [c, setC] = useState(p.initial);
  const [rows, setRows] = useState<Row[]>(() => p.initial.items.map((i, n) => ({ ...i, key: `i${n}` })));
  const [step, setStep] = useState<"write" | "review">("write");
  const [wrong, setWrong] = useState<string[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [checked, setChecked] = useState(false);
  const [letterhead, setLetterhead] = useState(p.letterhead);
  const [busy, start] = useTransition();

  const content: RxContent = useMemo(() => ({ ...c, items: rows.map(({ key: _key, ...i }) => i) }), [c, rows]);
  const set = <K extends keyof RxContent>(k: K, v: RxContent[K]) => { setChecked(false); setC((x) => ({ ...x, [k]: v })); };
  const change = (key: string, patch: Partial<RxItem>) => { setChecked(false); setRows((r) => r.map((x) => (x.key === key ? { ...x, ...patch } : x))); };

  const act = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string, then?: () => void) =>
    start(async () => {
      setMsg(null);
      const r = await fn().catch(() => ({ ok: false as const, error: "No connection. Nothing was saved. Please try again." }));
      setMsg(r.ok ? (done ? { ok: true, text: done } : null) : { ok: false, text: r.error });
      if (r.ok) then?.();
    });

  function review() {
    const w = problems(content);
    setWrong(w);
    setMsg(null);
    if (w.length) return;
    setChecked(false);
    setStep("review");
    window.scrollTo(0, 0);
    void saveDraftAction(p.bookingId, content).catch(() => null);
  }

  const note = msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-xl px-3.5 py-2.5 text-sm ${msg.ok ? "bg-brand-50 text-brand-700" : "bg-red-50 text-red-700"}`}>{msg.text}</p>;

  if (step === "review") {
    return (
      <div className="mx-auto max-w-[520px] space-y-4 lg:mx-0">
        <button type="button" onClick={() => { setStep("write"); setMsg(null); }} className="min-h-[44px] text-sm font-semibold text-brand-600">← Back to edit</button>
        <h2 className="text-2xl font-semibold tracking-[-0.02em]">Check and send</h2>
        <section className="card space-y-1.5 text-[15px]">
          <div className="text-[17px] font-semibold">{p.patientName}, {content.age} years</div>
          <div><strong>Diagnosis:</strong> {content.diagnosis}</div>
          <div><strong>Allergies:</strong> {content.allergies || "Not given"}</div>
        </section>
        <p className="text-sm text-slate-600">This is what the patient will read:</p>
        <PrescriptionView content={content} start={p.today} />
        {letterhead ? (
          <section className="card space-y-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-slate-600">Your signature</span>
              <button type="button" className="min-h-[44px] text-[13px] font-semibold text-brand-600" onClick={() => { setLetterhead(null); setChecked(false); }}>Change</button>
            </div>
            <svg viewBox="0 0 300 100" className="w-44" role="img" aria-label="Your signature"><path d={letterhead.signature_path} fill="none" stroke="#1E3A8A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
            <label className="flex min-h-[44px] items-start gap-3 text-[15px] leading-snug">
              <input type="checkbox" className="h-[22px] w-[22px] shrink-0 accent-brand-600" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
              I have checked the medicines, doses and the patient&apos;s age.
            </label>
          </section>
        ) : (
          <SignatureForm
            before={p.letterhead}
            busy={busy}
            onSave={(l) => act(() => saveSignatureAction(p.bookingId, l), "", () => setLetterhead(l))}
          />
        )}
        {note}
        <button
          type="button"
          disabled={busy || !checked || !letterhead}
          className="btn-primary min-h-[54px] w-full text-base"
          onClick={() => act(() => sendAction(p.bookingId, content, p.replaces, checked), "", () => {
            // A full page load: a client navigation can lose to the refresh the action itself triggers.
            window.location.assign(`/doctor/bookings/${p.bookingId}/prescription?sent=1`);
          })}
        >
          {busy ? <><Spinner /> Please wait…</> : "Sign and send"}
        </button>
        <p className="text-center text-sm leading-relaxed text-slate-600">The next screen opens WhatsApp with the message ready. After this it is locked. To correct it, you send a new one that replaces it.</p>
      </div>
    );
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-3">
      <div className="min-w-0 space-y-5 lg:col-span-2">
        <section className="card grid gap-4 sm:grid-cols-[minmax(0,1fr)_96px]">
          <Text label="Diagnosis" value={c.diagnosis} max={300} onChange={(v) => set("diagnosis", v)} />
          <div>
            <label className="label" htmlFor="rx-age">Age</label>
            <input id="rx-age" className="input" type="number" inputMode="numeric" min={0} max={130} value={c.age ?? ""} onChange={(e) => set("age", whole(e.target.value, 0, 130))} />
          </div>
          <Text label="Allergies the patient told you about" optional value={c.allergies} max={300} onChange={(v) => set("allergies", v)} placeholder="For example, penicillin, or none known" className="sm:col-span-2" />
          <Text label="Patient's address or city" optional value={c.address} max={200} onChange={(v) => set("address", v)} className="sm:col-span-2" />
        </section>

        <Search medicines={p.medicines} onAdd={(i) => { setChecked(false); setRows((r) => [...r, withKey(i)]); }} />

        {rows.map((r, n) => (
          <ItemCard key={r.key} n={n + 1} item={r} today={p.today}
            strengths={p.medicines.find((m) => m.name === r.name && m.form === r.form)?.strengths ?? []}
            onChange={(x) => change(r.key, x)} onRemove={() => { setChecked(false); setRows((x) => x.filter((y) => y.key !== r.key)); }} />
        ))}

        <section className="card space-y-4">
          <div>
            <label className="label" htmlFor="rx-advice">General advice <Optional /></label>
            <textarea id="rx-advice" rows={3} maxLength={1500} className="input" value={c.advice} onChange={(e) => set("advice", e.target.value)} placeholder="For example, keep the area dry" />
          </div>
          <Days label="See the patient again after" optional value={c.followUpDays} choices={[7, 14, 28]} onChange={(v) => set("followUpDays", v)} />
        </section>
      </div>

      <aside className="min-w-0 space-y-5">
        <section className="card space-y-3">
          <h2 className="text-lg font-semibold">Ready to send?</h2>
          <p className="text-sm leading-relaxed text-slate-600">You will see the full prescription first. Nothing is sent until you confirm.</p>
          {wrong.length > 0 && (
            <ul role="alert" className="list-disc space-y-1 rounded-xl bg-red-50 py-2.5 pl-8 pr-3.5 text-sm text-red-700">{wrong.map((w) => <li key={w}>{w}</li>)}</ul>
          )}
          {note}
          <button type="button" className="btn-primary w-full" disabled={busy} onClick={review}>Review prescription</button>
          <button type="button" className="btn-outline w-full" disabled={busy} onClick={() => act(() => saveDraftAction(p.bookingId, content), "Draft saved. The patient can't see it.")}>Save as draft</button>
        </section>
        <section className="card space-y-3">
          <h2 className="text-lg font-semibold">Start faster</h2>
          <p className="text-sm leading-relaxed text-slate-600">{p.templates.length ? "Adds the medicines and advice from one you saved. Check them for this patient." : "Save this prescription to start from it next time. The patient's details are left out."}</p>
          {p.templates.map((t) => (
            <button key={t.id} type="button" className="btn-secondary w-full justify-start text-left" onClick={() => {
              setChecked(false);
              setRows((r) => [...r, ...t.content.items.map(withKey)]);
              setC((x) => ({ ...x, diagnosis: x.diagnosis || t.content.diagnosis, advice: x.advice || t.content.advice, followUpDays: x.followUpDays ?? t.content.followUpDays }));
            }}>{t.name}</button>
          ))}
          {rows.length > 0 && <SaveTemplate busy={busy} onSave={(name) => act(() => saveTemplateAction(p.bookingId, name, content), "Saved for next time.", () => router.refresh())} />}
        </section>
        {p.videoNotice && (
          <section className="rounded-card bg-[#EEF4FF] p-5 text-sm leading-relaxed text-[#1E3A8A]">
            {p.videoNotice === "first" ? (
              <><strong>First consultation, by video.</strong> India&apos;s telemedicine guidelines limit what can be prescribed the first time, and never allow narcotic, psychotropic or Schedule X medicines online. Please check each medicine.</>
            ) : (
              <><strong>Video consultation.</strong> India&apos;s telemedicine guidelines never allow narcotic, psychotropic or Schedule X medicines online.</>
            )}
          </section>
        )}
      </aside>
    </div>
  );
}

function ItemCard({ n, item: i, today, strengths, onChange, onRemove }: { n: number; item: Row; today: string; strengths: string[]; onChange: (x: Partial<RxItem>) => void; onRemove: () => void }) {
  const id = i.key;
  const ready = i.days && (i.times.length || i.onlyIf) && (i.amount || i.where) && (i.frequency !== "weekly" || i.weekday !== null);
  const onlyWeekly = weeklyOnly(i);
  return (
    <section className="card space-y-[18px]" aria-label={`Medicine ${n}`}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="break-words text-lg font-semibold">{n}. {itemTitle(i)}</h3>
          {i.brands.length > 0 && <p className="mt-1 text-sm text-slate-500">Common brands: {i.brands.join(", ")}</p>}
        </div>
        <button type="button" className="btn-secondary btn-sm min-h-[44px] shrink-0" onClick={onRemove} aria-label={`Remove ${i.name}`}>Remove</button>
      </div>
      {i.caution && <p className="rounded-xl bg-[#FFF7ED] px-3.5 py-2.5 text-sm leading-relaxed text-[#7C2D12]"><strong>From the medicine list:</strong> {i.caution}</p>}
      {strengths.length > 1 ? (
        <Chips label="Strength" options={strengths.map((s) => [s, s])} on={[i.strength]} pick={(v) => onChange({ strength: v })} />
      ) : (
        <Text label="Strength" optional value={i.strength} max={60} onChange={(v) => onChange({ strength: v })} placeholder="For example, 10 mg or 1%" />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Text label="How much each time" value={i.amount} max={80} onChange={(v) => onChange({ amount: v })} placeholder={takesFood(i.form) ? "For example, 1 tablet" : "For example, a thin layer"} />
          <div className="mt-2 flex flex-wrap gap-2">
            {amountChoices(i.form).map((a) => <button key={a} type="button" className="btn-secondary btn-sm min-h-[44px]" onClick={() => onChange({ amount: a })}>{a}</button>)}
          </div>
        </div>
        {goesOnSkin(i.form)
          ? <Text label="Where" optional value={i.where} max={160} onChange={(v) => onChange({ where: v })} placeholder="For example, on the patch and 2 cm around it" />
          : <Text label="Only if needed?" optional value={i.onlyIf} max={120} onChange={(v) => onChange({ onlyIf: v })} placeholder="For example, when itching" />}
      </div>
      <Chips label="How often" options={(Object.entries(FREQUENCIES) as [Frequency, string][]).filter(([k]) => !onlyWeekly || k === "weekly")} on={[i.frequency]}
        pick={(v) => onChange({ frequency: v as Frequency, weekday: null })} />
      {i.frequency === "weekly" && <Chips label="On which day" options={DAY_NAMES.map((d, x) => [String(x), d])} on={[String(i.weekday)]} pick={(v) => onChange({ weekday: Number(v) })} />}
      <Chips label="When" options={TIMES.map((t) => [t, TIME_LABEL[t]])} on={i.times}
        pick={(v) => { const t = v as RxItem["times"][number]; onChange({ times: i.times.includes(t) ? i.times.filter((x) => x !== t) : [...i.times, t] }); }} />
      {takesFood(i.form) && <Chips label="Food" options={Object.entries(FOODS)} on={[i.food]} pick={(v) => onChange({ food: v as RxItem["food"] })} />}
      <Days label="For how long" value={i.days} choices={DAYS} onChange={(v) => onChange({ days: v })} />
      <Text label="Extra instruction" optional value={i.extra} max={300} onChange={(v) => onChange({ extra: v })} />
      <div className="rounded-2xl bg-brand-50 px-4 py-3.5" aria-live="polite" id={`${id}-reads`}>
        <div className="text-[13px] font-semibold text-brand-700">The patient will read</div>
        <p className="mt-1 break-words text-[15px] leading-normal">
          {ready ? [howToUse(i), howLong(i, today), i.extra, ...patientWarnings(i)].filter(Boolean).join(" ") : "Fill in how much, when and for how long to see it here."}
        </p>
      </div>
    </section>
  );
}

function Search({ medicines, onAdd }: { medicines: Medicine[]; onAdd: (i: RxItem) => void }) {
  const [q, setQ] = useState("");
  const [form, setForm] = useState("");
  const term = q.trim().toLowerCase();
  const hits = useMemo(() => {
    if (term.length < 2) return [];
    const rank = (m: Medicine) => (m.name.toLowerCase().startsWith(term) ? 0 : m.brands.some((b) => b.toLowerCase().startsWith(term)) ? 1 : 2);
    return medicines.filter((m) => m.name.toLowerCase().includes(term) || m.brands.some((b) => b.toLowerCase().includes(term)))
      .sort((a, b) => rank(a) - rank(b) || a.name.length - b.name.length).slice(0, 8);
  }, [medicines, term]);
  const add = (i: RxItem) => { onAdd(i); setQ(""); setForm(""); };
  return (
    <section className="card">
      <label className="label" htmlFor="rx-find">Add a medicine</label>
      <input id="rx-find" type="search" autoComplete="off" maxLength={160} className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a medicine or brand name" />
      {hits.length > 0 && (
        <ul className="mt-2 divide-y divide-line">
          {hits.map((m) => (
            <li key={`${m.name}|${m.form}`}>
              <button type="button" className="flex min-h-[52px] w-full flex-col justify-center rounded-lg px-2 py-2 text-left hover:bg-slate-50" onClick={() => add(newItem(m))}>
                <span className="text-[15px] font-semibold">{m.name} {m.form}</span>
                <span className="text-[13px] text-slate-500">{[m.strengths.join(", "), m.brands.join(", ")].filter(Boolean).join(" · ")}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {term.length >= 2 && (
        <div className="mt-3 border-t border-line pt-3">
          <div className="text-sm">Not in the list? Add <strong>{q.trim()}</strong> yourself. Choose what it is:</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {FORMS.map((f) => <Chip key={f} on={form === f} onClick={() => setForm(f)}>{f}</Chip>)}
          </div>
          <button type="button" disabled={!form} className="btn-secondary mt-3" onClick={() => add(newItem({ name: q.trim(), form, strengths: [], brands: [], caution: "" }))}>Add it</button>
          <p className="hint">It has no safety notes. It is saved to your own list once you send the prescription.</p>
        </div>
      )}
    </section>
  );
}

function SignatureForm({ before, busy, onSave }: { before: Letterhead | null; busy: boolean; onSave: (l: Letterhead) => void }) {
  const [path, setPath] = useState("");
  const [address, setAddress] = useState(before?.clinic_address ?? "");
  const [contact, setContact] = useState(before?.contact ?? "");
  return (
    <section className="card space-y-4">
      <div>
        <h3 className="text-lg font-semibold">{before ? "Change your signature" : "Add your signature"}</h3>
        <p className="mt-1 text-sm text-slate-600">You do this once. It is printed on the prescriptions you send.</p>
      </div>
      <SignaturePad value="" onChange={setPath} />
      <Text label="Clinic address" optional value={address} max={200} onChange={setAddress} />
      <Text label="Phone or email for patients" optional value={contact} max={120} onChange={setContact} />
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-primary" disabled={busy || path.length < 10} onClick={() => onSave({ signature_path: path, clinic_address: address, contact })}>Save signature</button>
        {before && <button type="button" className="btn-outline" disabled={busy} onClick={() => onSave({ ...before, clinic_address: address, contact })}>Keep the old one</button>}
      </div>
    </section>
  );
}

function SaveTemplate({ busy, onSave }: { busy: boolean; onSave: (name: string) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  if (!open) return <button type="button" className="min-h-[44px] text-sm font-semibold text-brand-600" onClick={() => setOpen(true)}>Save this one for next time</button>;
  return (
    <div className="space-y-2">
      <Text label="Name" value={name} max={60} onChange={setName} placeholder="For example, ringworm, adult" />
      <button type="button" className="btn-secondary w-full" disabled={busy || name.trim().length < 2} onClick={() => { onSave(name); setOpen(false); setName(""); }}>Save</button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Small inputs
// ---------------------------------------------------------------------------

const whole = (v: string, min: number, max: number) => {
  const n = Number(v);
  return v === "" || !Number.isInteger(n) || n < min || n > max ? null : n;
};
const Optional = () => <span className="font-normal text-slate-500">(optional)</span>;

function Text({ label, optional, value, onChange, max, placeholder, className }: { label: string; optional?: boolean; value: string; onChange: (v: string) => void; max: number; placeholder?: string; className?: string }) {
  return (
    <label className={`block min-w-0 ${className ?? ""}`}>
      <span className="label">{label} {optional && <Optional />}</span>
      <input className="input" value={value} maxLength={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={`min-h-[44px] rounded-xl border px-[15px] text-sm ${on ? "border-brand-600 bg-brand-600 font-semibold text-white" : "border-slate-300 bg-white font-medium text-slate-700"}`}>
      {children}
    </button>
  );
}

function Chips({ label, options, on, pick }: { label: string; options: [string, string][]; on: string[]; pick: (v: string) => void }) {
  return (
    <fieldset className="min-w-0">
      <legend className="label">{label}</legend>
      <div className="flex flex-wrap gap-2">{options.map(([v, t]) => <Chip key={v} on={on.includes(v)} onClick={() => pick(v)}>{t}</Chip>)}</div>
    </fieldset>
  );
}

function Days({ label, optional, value, choices, onChange }: { label: string; optional?: boolean; value: number | null; choices: number[]; onChange: (v: number | null) => void }) {
  const [other, setOther] = useState(value !== null && !choices.includes(value));
  return (
    <fieldset className="min-w-0">
      <legend className="label">{label} {optional && <Optional />}</legend>
      <div className="flex flex-wrap items-center gap-2">
        {choices.map((d) => <Chip key={d} on={!other && value === d} onClick={() => { setOther(false); onChange(optional && value === d ? null : d); }}>{daysText(d)}</Chip>)}
        <Chip on={other} onClick={() => { setOther(!other); onChange(null); }}>Other</Chip>
        {other && (
          <label className="flex items-center gap-2 text-sm">
            <input type="number" inputMode="numeric" min={1} max={365} className="input w-24" aria-label={`${label}, number of days`} value={value ?? ""} onChange={(e) => onChange(whole(e.target.value, 1, 365))} /> days
          </label>
        )}
      </div>
    </fieldset>
  );
}
