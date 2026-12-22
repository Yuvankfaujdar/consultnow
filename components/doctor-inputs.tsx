"use client";

import { useRef, useState } from "react";

/* ------------------------------------------------------------------ */
/* Photo                                                               */
/* ------------------------------------------------------------------ */

const PHOTO_PX = 640;

/**
 * Pick a photo from the phone or computer. It is cropped to a centred square and shrunk to
 * 640×640 JPEG in the browser, then sent with the form as `photo_data` (about 60–120 KB),
 * so any size of camera photo works. `photo_url` keeps the current photo; `photo_remove`
 * clears it.
 */
export function PhotoInput({ current }: { current?: string | null }) {
  const [preview, setPreview] = useState<string | null>(current ?? null);
  const [data, setData] = useState("");
  const [removed, setRemoved] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  async function onPick(file: File | undefined) {
    setError("");
    if (!file) return;
    if (!file.type.startsWith("image/")) return setError("Pick an image file (JPG, PNG or WebP).");
    try {
      const url = await toSquareJpeg(file);
      setPreview(url);
      setData(url);
      setRemoved(false);
    } catch {
      setError("This browser can't read that photo. Use a JPG, PNG or WebP (iPhone photos work from Safari).");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <div className="flex items-center gap-4">
      <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-[24px] bg-slate-100 text-slate-400">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="Doctor photo" className="h-full w-full object-cover" />
        ) : (
          <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth={1.6}>
            <circle cx="12" cy="8" r="4" />
            <path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" />
          </svg>
        )}
      </div>
      <div className="space-y-1.5">
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary btn-sm" onClick={() => fileRef.current?.click()}>
            {preview ? "Change photo" : "Upload photo"}
          </button>
          {preview && (
            <button
              type="button"
              className="btn-sm text-sm font-medium text-slate-500 hover:text-red-600"
              onClick={() => {
                setPreview(null);
                setData("");
                setRemoved(true);
              }}
            >
              Remove
            </button>
          )}
        </div>
        <p className="hint !mt-0">JPG, PNG or WebP. A square, face-centred photo looks best. It&apos;s resized for you.</p>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" className="hidden" onChange={(e) => onPick(e.target.files?.[0])} />
      <input type="hidden" name="photo_data" value={data} />
      <input type="hidden" name="photo_remove" value={removed ? "1" : ""} />
    </div>
  );
}

async function toSquareJpeg(file: File): Promise<string> {
  const bitmap = await loadImage(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const sx = (bitmap.width - side) / 2;
  const sy = (bitmap.height - side) / 2;
  const out = Math.min(PHOTO_PX, side);
  const canvas = document.createElement("canvas");
  canvas.width = out;
  canvas.height = out;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, out, out);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, out, out);
  return canvas.toDataURL("image/jpeg", 0.85);
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("decode"));
    };
    img.src = url;
  });
}

/* ------------------------------------------------------------------ */
/* Weekly hours                                                        */
/* ------------------------------------------------------------------ */

type Range = { start: string; end: string };
const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const TIMES: string[] = [];
for (let m = 0; m <= 24 * 60; m += 15) {
  TIMES.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
}

export function timeLabel(t: string) {
  const [h, m] = t.split(":").map(Number);
  if (h === 24) return "12:00 AM (midnight)";
  const ap = h < 12 ? "AM" : "PM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${ap}`;
}

function parse(text: string): Range[] {
  return text
    .split(",")
    .map((p) => p.trim().match(/^(\d{2}:\d{2})-(\d{2}:\d{2})$/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => ({ start: m[1], end: m[2] === "23:59" ? "24:00" : m[2] }));
}

function nextRange(prev?: Range): Range {
  if (!prev) return { start: "10:00", end: "13:00" };
  const i = TIMES.indexOf(prev.end);
  const s = TIMES[Math.min(i + 16, TIMES.length - 2)] ?? "17:00";
  const e = TIMES[Math.min(TIMES.indexOf(s) + 12, TIMES.length - 1)];
  return { start: s, end: e };
}

/**
 * One row per weekday: a switch to open or close the day and start/end time pickers for
 * each range. Submits `day_0` … `day_6` as "10:00-13:00, 17:00-20:00", the same format the
 * server already reads.
 */
export function WeeklyHoursPicker({ initial }: { initial: string[] }) {
  const [days, setDays] = useState<Range[][]>(() => initial.map(parse));

  const update = (wd: number, fn: (r: Range[]) => Range[]) => setDays((all) => all.map((r, i) => (i === wd ? fn(r) : r)));
  const copyFrom = (wd: number, onlyOpen: boolean) =>
    setDays((all) => all.map((r, i) => (i === wd || (onlyOpen && r.length === 0) ? r : all[wd].map((x) => ({ ...x })))));

  return (
    <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
      {days.map((ranges, wd) => {
        const open = ranges.length > 0;
        const value = ranges.map((r) => `${r.start}-${r.end}`).join(", ");
        return (
          <div key={wd} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-start">
            <input type="hidden" name={`day_${wd}`} value={value} />
            <label className="flex w-28 shrink-0 cursor-pointer items-center gap-3 pt-1.5">
              <span
                role="switch"
                aria-checked={open}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === " " || e.key === "Enter") {
                    e.preventDefault();
                    update(wd, (r) => (r.length ? [] : [nextRange()]));
                  }
                }}
                onClick={() => update(wd, (r) => (r.length ? [] : [nextRange()]))}
                className={`relative h-6 w-10 rounded-full transition-colors ${open ? "bg-brand-500" : "bg-slate-300"}`}
              >
                <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${open ? "left-[18px]" : "left-0.5"}`} />
              </span>
              <span className={`text-sm font-medium ${open ? "text-slate-900" : "text-slate-400"}`}>{SHORT_DAYS[wd]}</span>
            </label>

            <div className="flex-1 space-y-2">
              {!open && <p className="pt-1.5 text-sm text-slate-400">Day off</p>}
              {ranges.map((r, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <TimeSelect value={r.start} onChange={(v) => update(wd, (rs) => rs.map((x, j) => (j === i ? { ...x, start: v } : x)))} max={r.end} />
                  <span className="text-sm text-slate-400">to</span>
                  <TimeSelect value={r.end} onChange={(v) => update(wd, (rs) => rs.map((x, j) => (j === i ? { ...x, end: v } : x)))} min={r.start} />
                  <button
                    type="button"
                    aria-label="Remove this range"
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                    onClick={() => update(wd, (rs) => rs.filter((_, j) => j !== i))}
                  >
                    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
                      <path d="M5 5l10 10M15 5L5 15" />
                    </svg>
                  </button>
                </div>
              ))}
              {open && (
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] font-semibold text-brand-600">
                  <button type="button" onClick={() => update(wd, (rs) => [...rs, nextRange(rs[rs.length - 1])])}>
                    + Add break / another range
                  </button>
                  <button type="button" onClick={() => copyFrom(wd, false)}>Copy to all days</button>
                  {days.some((d, i) => i !== wd && d.length > 0) && (
                    <button type="button" className="text-slate-500" onClick={() => copyFrom(wd, true)}>Copy to open days only</button>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function TimeSelect({ value, onChange, min, max }: { value: string; onChange: (v: string) => void; min?: string; max?: string }) {
  const options = TIMES.includes(value) ? TIMES : [...TIMES, value].sort();
  return (
    <select className="input w-auto py-2 pr-8" value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((t) => (
        <option key={t} value={t} disabled={(min !== undefined && t <= min) || (max !== undefined && t >= max)}>
          {timeLabel(t)}
        </option>
      ))}
    </select>
  );
}

/* ------------------------------------------------------------------ */
/* Consultations on the create form                                    */
/* ------------------------------------------------------------------ */

type Draft = { key: number; name: string; mode: "slot" | "per_minute"; duration: string; price: string; perMinute: string; min: string; max: string };

const blank = (key: number, name: string): Draft => ({ key, name, mode: "slot", duration: "15", price: "", perMinute: "", min: "1", max: "30" });

/**
 * Several consultation types for a new doctor, each a fixed price per slot or a price
 * per minute. Submits parallel c_* fields, one entry per row.
 */
export function ConsultationsInput() {
  const [rows, setRows] = useState<Draft[]>([blank(0, "Online consultation")]);
  const set = (key: number, patch: Partial<Draft>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const suggestions = ["Follow-up", "Quick query", "Report review"];

  return (
    <div className="space-y-3">
      {rows.map((r, i) => (
        <div key={r.key} className="space-y-3 rounded-2xl bg-slate-50 p-3">
          <input type="hidden" name="c_mode" value={r.mode} />
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[180px] flex-1">
              <label className="label">Name</label>
              <input name="c_name" className="input" value={r.name} onChange={(e) => set(r.key, { name: e.target.value })} placeholder="Online consultation" />
            </div>
            <div role="radiogroup" aria-label="Pricing" className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200/70 p-1">
              {([["slot", "Fixed price"], ["per_minute", "Per minute"]] as const).map(([v, l]) => (
                <button key={v} type="button" role="radio" aria-checked={r.mode === v} onClick={() => set(r.key, { mode: v })}
                  className={`min-h-[36px] rounded-lg px-3 text-sm font-semibold ${r.mode === v ? "bg-white text-ink shadow-sm" : "text-slate-600"}`}>
                  {l}
                </button>
              ))}
            </div>
            {rows.length > 1 && (
              <button type="button" aria-label={`Remove consultation ${i + 1}`} className="rounded-lg p-2 text-slate-400 hover:bg-slate-200 hover:text-red-600"
                onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>
                <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}><path d="M5 5l10 10M15 5L5 15" /></svg>
              </button>
            )}
          </div>
          {r.mode === "slot" ? (
            <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
              <div>
                <label className="label">Length (minutes)</label>
                <input name="c_duration" type="number" inputMode="numeric" min={1} max={240} className="input" value={r.duration} onChange={(e) => set(r.key, { duration: e.target.value })} />
              </div>
              <div>
                <label className="label">Price (₹)</label>
                <input name="c_price" inputMode="decimal" className="input" value={r.price} onChange={(e) => set(r.key, { price: e.target.value })} placeholder="500" />
              </div>
              <input type="hidden" name="c_per_minute" value="" /><input type="hidden" name="c_min" value="" /><input type="hidden" name="c_max" value="" />
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-3 sm:max-w-md">
              <div>
                <label className="label">₹ per minute</label>
                <input name="c_per_minute" inputMode="decimal" className="input" value={r.perMinute} onChange={(e) => set(r.key, { perMinute: e.target.value })} placeholder="30" />
              </div>
              <div>
                <label className="label">Min minutes</label>
                <input name="c_min" type="number" inputMode="numeric" min={1} max={240} className="input" value={r.min} onChange={(e) => set(r.key, { min: e.target.value })} />
              </div>
              <div>
                <label className="label">Max minutes</label>
                <input name="c_max" type="number" inputMode="numeric" min={1} max={240} className="input" value={r.max} onChange={(e) => set(r.key, { max: e.target.value })} />
              </div>
              <input type="hidden" name="c_duration" value="" /><input type="hidden" name="c_price" value="" />
              <p className="hint col-span-3 !mt-0">The patient picks how many minutes and pays for them in advance.</p>
            </div>
          )}
        </div>
      ))}
      <button type="button" className="text-sm font-semibold text-brand-600"
        onClick={() => setRows((rs) => [...rs, blank(Math.max(...rs.map((x) => x.key)) + 1, suggestions.find((s) => !rs.some((x) => x.name === s)) ?? "")])}>
        + Add another consultation
      </button>
    </div>
  );
}
