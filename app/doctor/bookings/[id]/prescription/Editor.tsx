"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  amountChoices, DAY_NAMES, daysText, defaultAmount, FOODS, FREQUENCIES, goesOnSkin, howLong, howToUse, itemProblems,
  itemTitle, patientWarnings, problems, takesFood, TIME_LABEL, TIMES, weeklyOnly, type Frequency, type RxContent, type RxItem,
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

/**
 * What the doctor last had on screen, by the page data it started from. The browser's Back button
 * reuses that old data, and without this it would bring back, and then save, an older draft.
 */
const recent = new WeakMap<RxContent, RxContent>();

export function Editor(p: {
  bookingId: string;
  initial: RxContent;
  replaces: string | null;
  today: string;
  medicines: Medicine[];
  templates: Template[];
  letterhead: Letterhead | null;
  /** The same patient's previous prescription. */
  last: { on: string; content: RxContent } | null;
  /** What the patient wrote when booking. */
  reason: string;
  videoNotice: "first" | "later" | null;
  patientName: string;
}) {
  const router = useRouter();
  const [from] = useState(() => recent.get(p.initial) ?? p.initial);
  const [c, setC] = useState(from);
  const [rows, setRows] = useState<Row[]>(() => from.items.map((i, n) => ({ ...i, key: `i${n}` })));
  const [step, setStep] = useState<"write" | "review">("write");
  const [wrong, setWrong] = useState<string[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [checked, setChecked] = useState(false);
  const [letterhead, setLetterhead] = useState(p.letterhead);
  /** One medicine is open at a time; the rest are one line each. */
  const [open, setOpen] = useState<string | null>(null);
  const [saved, setSaved] = useState<"" | "saving" | "saved" | "failed">("");
  const [busy, start] = useTransition();

  const content: RxContent = useMemo(() => ({ ...c, items: rows.map(({ key: _key, ...i }) => i) }), [c, rows]);
  const set = <K extends keyof RxContent>(k: K, v: RxContent[K]) => { setChecked(false); setC((x) => ({ ...x, [k]: v })); };
  const change = (key: string, patch: Partial<RxItem>) => { setChecked(false); setRows((r) => r.map((x) => (x.key === key ? { ...x, ...patch } : x))); };

  // Saves the draft by itself, shortly after the doctor stops typing.
  const lastSaved = useRef(from === p.initial ? JSON.stringify(content) : "");
  useEffect(() => {
    const now = JSON.stringify(content);
    if (step !== "write" || now === lastSaved.current) return;
    setSaved("saving");
    const t = setTimeout(async () => {
      const r = await saveDraftAction(p.bookingId, content).catch(() => null);
      if (r?.ok) lastSaved.current = now;
      setSaved(r?.ok ? "saved" : "failed");
    }, 1000);
    return () => clearTimeout(t);
  }, [content, step, p.bookingId]);
  // Leaving within that second still saves the last edit.
  const latest = useRef({ content, step });
  latest.current = { content, step };
  useEffect(() => { recent.set(p.initial, content); }, [content, p.initial]);
  useEffect(() => () => {
    const l = latest.current;
    if (l.step === "write" && JSON.stringify(l.content) !== lastSaved.current) void saveDraftAction(p.bookingId, l.content).catch(() => null);
  }, [p.bookingId]);

  function addItems(items: RxItem[], from?: RxContent) {
    const fresh = items.map(withKey);
    setChecked(false);
    setWrong([]);
    setRows((r) => [...r, ...fresh]);
    setOpen(fresh.find((x) => itemProblems(x).length)?.key ?? null);
    if (from) setC((x) => ({ ...x, diagnosis: x.diagnosis || from.diagnosis, advice: x.advice || from.advice, followUpDays: x.followUpDays ?? from.followUpDays }));
  }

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
    if (w.length) {
      // Open the first unfinished medicine, so the doctor doesn't have to look for it.
      const bad = rows.find((r) => itemProblems(r).length);
      if (bad) setOpen(bad.key);
      return;
    }
    setChecked(false);
    setStep("review");
    window.scrollTo(0, 0);
    void saveDraftAction(p.bookingId, content).then((r) => { if (r.ok) lastSaved.current = JSON.stringify(content); }).catch(() => null);
  }

  const note = msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-xl px-3.5 py-2.5 text-sm ${msg.ok ? "bg-brand-50 text-brand-700" : "bg-red-50 text-red-700"}`}>{msg.text}</p>;

  if (step === "review") {
    return (
      <div className="mx-auto max-w-[520px] space-y-4 lg:mx-0">
        <button type="button" onClick={() => { setStep("write"); setMsg(null); }} className="min-h-[44px] text-sm font-semibold text-brand-600">← Back to edit</button>
        <div>
          <p className="text-[13px] font-semibold text-slate-500">Step 2 of 2</p>
          <h2 className="text-2xl font-semibold tracking-[-0.02em]">Check and send</h2>
        </div>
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
            {p.videoNotice && (
              <p className="text-sm leading-relaxed text-slate-600">
                {p.videoNotice === "first" ? "This is a first consultation by video, so India's telemedicine guidelines limit what you can prescribe. " : ""}
                Narcotic, psychotropic and Schedule X medicines can never be prescribed online.
              </p>
            )}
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

  const starts = [
    ...(p.last ? [{ key: "last", label: `Same as last time, ${p.last.on}`, content: p.last.content }] : []),
    ...p.templates.map((t) => ({ key: t.id, label: t.name, content: t.content })),
  ];
  const general = wrong.filter((w) => !rows.some((r) => w.startsWith(`${r.name}: `)));

  return (
    <div className="max-w-[680px] space-y-4">
      <p className="text-[13px] font-semibold text-slate-500">Step 1 of 2</p>

      <section className="card space-y-4">
        {p.reason && <p className="break-words text-[15px] leading-relaxed"><span className="text-slate-500">Patient wrote:</span> {p.reason}</p>}
        <Text label="Diagnosis" value={c.diagnosis} max={300} onChange={(v) => set("diagnosis", v)} />
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <label className="block w-[84px]">
            <span className="label">Age</span>
            <input className="input" type="number" inputMode="numeric" min={0} max={130} value={c.age ?? ""} onChange={(e) => set("age", whole(e.target.value, 0, 130))} />
          </label>
          <Text className="flex-1 basis-[220px]" label="Allergies" optional value={c.allergies} max={300} onChange={(v) => set("allergies", v)} />
          {!c.allergies && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-secondary min-h-[48px]" onClick={() => set("allergies", "None known")}>None known</button>
              {p.last?.content.allergies && !/^none/i.test(p.last.content.allergies) && (
                <button type="button" className="btn-secondary min-h-[48px]" onClick={() => set("allergies", p.last!.content.allergies)}>Last time: {p.last.content.allergies}</button>
              )}
            </div>
          )}
        </div>
      </section>

      {rows.length === 0 && starts.length > 0 && (
        <section className="px-1">
          <div className="label">Start from</div>
          <div className="flex flex-wrap gap-2">
            {starts.map((t) => <Chip key={t.key} on={false} onClick={() => addItems(t.content.items, t.content)}>{t.label}</Chip>)}
          </div>
        </section>
      )}

      {rows.map((r, n) => (
        <ItemCard key={r.key} n={n + 1} item={r} today={p.today} open={open === r.key} tried={wrong.length > 0}
          strengths={p.medicines.find((m) => m.name === r.name && m.form === r.form)?.strengths ?? []}
          onOpen={(o) => setOpen(o ? r.key : null)}
          onChange={(x) => change(r.key, x)} onRemove={() => { setChecked(false); setWrong([]); setRows((x) => x.filter((y) => y.key !== r.key)); }} />
      ))}

      <Search medicines={p.medicines} first={rows.length === 0} onAdd={(i) => addItems([i])} />

      <section className="card space-y-4">
        <div>
          <label className="label" htmlFor="rx-advice">General advice <Optional /></label>
          <textarea id="rx-advice" rows={2} maxLength={1500} className="input" value={c.advice} onChange={(e) => set("advice", e.target.value)} />
        </div>
        <Days label="See the patient again after" optional value={c.followUpDays} choices={[7, 14, 28]} onChange={(v) => set("followUpDays", v)} />
        <Text label="Patient's address" optional value={c.address} max={200} onChange={(v) => set("address", v)} />
      </section>

      {rows.length > 0 && <SaveTemplate busy={busy} onSave={(name) => act(() => saveTemplateAction(p.bookingId, name, content), "Saved. You can start from it next time.", () => router.refresh())} />}

      <div className="above-tabbar sticky z-20 -mx-5 space-y-2 border-t border-slate-200 bg-slate-50 px-5 py-3 sm:mx-0 sm:px-1">
        {general.length > 0 && <ul role="alert" className="space-y-1 rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{general.map((w) => <li key={w}>{w}</li>)}</ul>}
        {note}
        <div className="flex items-center justify-between gap-4">
          <span role="status" className={`text-[13px] ${saved === "failed" ? "font-semibold text-red-700" : "text-slate-500"}`}>
            {{ "": "Nothing is sent yet", saving: "Saving draft…", saved: "Draft saved. Nothing is sent yet", failed: "Draft not saved. Keep this page open" }[saved]}
          </span>
          <button type="button" className="btn-primary shrink-0" disabled={busy} onClick={review}>Review prescription</button>
        </div>
      </div>
    </div>
  );
}

function ItemCard({ n, item: i, today, strengths, open, tried, onOpen, onChange, onRemove }: {
  n: number; item: Row; today: string; strengths: string[]; open: boolean;
  /** The doctor pressed Review, so missing answers are shown as errors. */
  tried: boolean;
  onOpen: (open: boolean) => void; onChange: (x: Partial<RxItem>) => void; onRemove: () => void;
}) {
  const card = useRef<HTMLElement>(null);
  // Answers that aren't the usual ones are never hidden.
  const [more, setMore] = useState(Boolean(i.onlyIf || i.extra) || i.frequency === "alternate");
  const missing = itemProblems(i);
  const weekly = i.frequency === "weekly";
  const onlyWeekly = weeklyOnly(i);
  const sentence = [howToUse(i), howLong(i, today), i.extra, ...patientWarnings(i)].filter(Boolean).join(" ");

  useEffect(() => {
    if (open) card.current?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [open]);

  const title = <h3 className="break-words text-lg font-semibold">{n}. {itemTitle(i)}</h3>;
  const next = missing[0] && missing[0][0].toUpperCase() + missing[0].slice(1);

  if (!open) {
    return (
      <section ref={card} className="card flex items-start justify-between gap-4 py-4" aria-label={`Medicine ${n}`}>
        <div className="min-w-0">
          {title}
          {missing.length ? <p className="mt-1 text-[15px] font-medium text-[#9A3412]">Not finished. {next}</p> : <p className="mt-1 break-words text-[15px] leading-normal text-slate-700">{sentence}</p>}
        </div>
        <button type="button" className="btn-secondary btn-sm min-h-[44px] shrink-0" onClick={() => onOpen(true)} aria-label={`Edit ${i.name}`}>Edit</button>
      </section>
    );
  }

  return (
    <section ref={card} className="card scroll-mb-28 scroll-mt-4 space-y-[18px]" aria-label={`Medicine ${n}`}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          {title}
          {i.brands.length > 0 && <p className="mt-0.5 text-sm text-slate-500">{i.brands.slice(0, 3).join(", ")}</p>}
        </div>
        <button type="button" className="min-h-[44px] shrink-0 text-sm font-semibold text-slate-600 hover:text-red-700" onClick={onRemove} aria-label={`Remove ${i.name}`}>Remove</button>
      </div>
      {i.caution && <p className="rounded-xl bg-[#FFF7ED] px-3.5 py-2.5 text-sm font-medium text-[#7C2D12]">{i.caution}</p>}
      {strengths.length > 1 && <Chips label="Strength" options={strengths.map((s) => [s, s])} on={[i.strength]} pick={(v) => onChange({ strength: v })} />}
      {strengths.length === 0 && <Text label="Strength" optional value={i.strength} max={60} onChange={(v) => onChange({ strength: v })} placeholder="For example, 10 mg or 1%" />}
      <Amount item={i} onChange={onChange} />
      {goesOnSkin(i.form) && <Text label="Where" optional value={i.where} max={160} onChange={(v) => onChange({ where: v })} placeholder="For example, on the patch and 2 cm around it" />}
      {weekly && <Chips label="Once a week, on" options={DAY_NAMES.map((d, x) => [String(x), d.slice(0, 3)])} on={[String(i.weekday)]} pick={(v) => onChange({ weekday: Number(v) })} />}
      <Chips label="When" options={TIMES.map((t) => [t, TIME_LABEL[t]])} on={i.times}
        pick={(v) => { const t = v as RxItem["times"][number]; onChange({ times: i.times.includes(t) ? i.times.filter((x) => x !== t) : weekly ? [t] : [...i.times, t] }); }} />
      {takesFood(i.form) && <Chips label="Food" options={Object.entries(FOODS)} on={[i.food]} pick={(v) => onChange({ food: v as RxItem["food"] })} />}
      <Days label="For how long" value={i.days} choices={weekly ? DAYS.filter((d) => d >= 7) : DAYS} onChange={(v) => onChange({ days: v })} />
      {more ? (
        <>
          {!onlyWeekly && <Chips label="How often" options={Object.entries(FREQUENCIES)} on={[i.frequency]}
            pick={(v) => onChange({ frequency: v as Frequency, weekday: null, times: v === "weekly" ? i.times.slice(0, 1) : i.times })} />}
          {!goesOnSkin(i.form) && <Text label="Only if needed" optional value={i.onlyIf} max={120} onChange={(v) => onChange({ onlyIf: v })} placeholder="For example, when itching" />}
          <Text label="Extra instruction" optional value={i.extra} max={300} onChange={(v) => onChange({ extra: v })} />
        </>
      ) : (
        <button type="button" className="min-h-[44px] text-left text-sm font-semibold text-brand-600" onClick={() => setMore(true)}>
          {onlyWeekly ? "Add an extra instruction" : goesOnSkin(i.form) ? "Not every day, or an extra instruction" : "Not every day, only if needed, or an extra instruction"}
        </button>
      )}
      <div className={`rounded-2xl px-4 py-3.5 ${missing.length && tried ? "bg-red-50 text-red-700" : "bg-brand-50"}`} aria-live="polite">
        {missing.length ? (
          <p className="text-[15px] font-medium">{next}</p>
        ) : (
          <>
            <div className="text-[13px] font-semibold text-brand-700">The patient will read</div>
            <p className="mt-1 break-words text-[15px] leading-normal">{sentence}</p>
          </>
        )}
      </div>
      {!missing.length && <button type="button" className="btn-secondary w-full" onClick={() => onOpen(false)}>Done</button>}
    </section>
  );
}

/** Tap a usual dose, or type another. Nothing is chosen for the doctor. */
function Amount({ item: i, onChange }: { item: Row; onChange: (x: Partial<RxItem>) => void }) {
  const choices = amountChoices(i.form);
  const [other, setOther] = useState(!choices.length || (i.amount !== "" && !choices.includes(i.amount)));
  if (!choices.length) return <Text label="How much each time" value={i.amount} max={80} onChange={(v) => onChange({ amount: v })} />;
  return (
    <div className="space-y-2">
      <fieldset className="min-w-0">
        <legend className="label">How much each time</legend>
        <div className="flex flex-wrap items-center gap-2">
          {choices.map((a) => <Chip key={a} on={!other && i.amount === a} onClick={() => { setOther(false); onChange({ amount: a }); }}>{a}</Chip>)}
          <Chip on={other} onClick={() => { setOther(!other); onChange({ amount: "" }); }}>Other</Chip>
          {other && <input className="input w-44" aria-label="How much each time, in your words" maxLength={80} value={i.amount} onChange={(e) => onChange({ amount: e.target.value })} placeholder="Half a tablet" />}
        </div>
      </fieldset>
    </div>
  );
}

function Search({ medicines, first, onAdd }: { medicines: Medicine[]; first: boolean; onAdd: (i: RxItem) => void }) {
  const [q, setQ] = useState("");
  const [byHand, setByHand] = useState(false);
  const term = q.trim().toLowerCase();
  const hits = useMemo(() => {
    if (term.length < 2) return [];
    const rank = (m: Medicine) => (m.name.toLowerCase().startsWith(term) ? 0 : m.brands.some((b) => b.toLowerCase().startsWith(term)) ? 1 : 2);
    return medicines.filter((m) => m.name.toLowerCase().includes(term) || m.brands.some((b) => b.toLowerCase().includes(term)))
      .sort((a, b) => rank(a) - rank(b) || a.name.length - b.name.length).slice(0, 8);
  }, [medicines, term]);
  const add = (i: RxItem) => { onAdd(i); setQ(""); setByHand(false); };
  return (
    <section className="card">
      <label className="label" htmlFor="rx-find">{first ? "Add a medicine" : "Add another medicine"}</label>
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
          {byHand ? <><div className="text-sm">What is <strong>{q.trim()}</strong>?</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {FORMS.map((f) => <Chip key={f} on={false} onClick={() => add(newItem({ name: q.trim(), form: f, strengths: [], brands: [], caution: "" }))}>{f}</Chip>)}
          </div>
          <p className="hint">It won&apos;t have safety notes. It is saved to your own list once you send the prescription.</p></>
          : <button type="button" className="min-h-[44px] text-sm font-semibold text-brand-600" onClick={() => setByHand(true)}>Not in the list? Add &quot;{q.trim()}&quot; yourself</button>}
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
  if (!open) return <button type="button" className="min-h-[44px] text-sm font-semibold text-brand-600" onClick={() => setOpen(true)}>Save these medicines for other patients</button>;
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
