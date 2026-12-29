"use client";

import { useRef, useState } from "react";
import { MAX_PHOTOS, MAX_PHOTO_BYTES } from "@/lib/photo-limits";

export type PatientPhoto = { id: string; blob: Blob; url: string };

/** Shrinks a photo to a JPEG small enough to send. Redrawing it also drops its location data. */
async function toJpeg(file: File): Promise<Blob> {
  const src = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    let side = 1600;
    let quality = 0.85;
    for (let i = 0; i < 6; i++) {
      const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const ctx = c.getContext("2d");
      if (!ctx) throw new Error("no canvas");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", quality));
      if (!blob) throw new Error("no blob");
      if (blob.size <= MAX_PHOTO_BYTES) return blob;
      side = Math.round(side * 0.8);
      quality = Math.max(0.7, quality - 0.05);
    }
    throw new Error("too large");
  } finally {
    URL.revokeObjectURL(src);
  }
}

export function PatientPhotos({ photos, onChange, disabled, max = MAX_PHOTOS }: { photos: PatientPhoto[]; onChange: (p: PatientPhoto[]) => void; disabled?: boolean; max?: number }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const locked = disabled || reading;

  async function onPick(list: FileList | null) {
    const picked = Array.from(list ?? []);
    if (fileRef.current) fileRef.current.value = "";
    if (!picked.length) return;
    const room = max - photos.length;
    setError("");
    setReading(true);
    const added: PatientPhoto[] = [];
    let unreadable = 0;
    for (const f of picked.slice(0, room)) {
      try {
        const blob = await toJpeg(f);
        added.push({ id: crypto.randomUUID(), blob, url: URL.createObjectURL(blob) });
      } catch {
        unreadable++;
      }
    }
    setReading(false);
    if (added.length) onChange([...photos, ...added]);
    if (unreadable) setError(unreadable === 1 ? "One photo couldn't be read. Try a JPG or PNG." : `${unreadable} photos couldn't be read. Try JPG or PNG.`);
    else if (picked.length > room) setError(`You can add up to ${max}${max < MAX_PHOTOS ? " more" : ""} photo${max === 1 ? "" : "s"}, so only the first ${room} ${room === 1 ? "was" : "were"} added.`);
  }

  function remove(p: PatientPhoto) {
    URL.revokeObjectURL(p.url);
    setError("");
    onChange(photos.filter((x) => x.id !== p.id));
  }

  const empty = photos.length === 0;
  return (
    <div>
      <div className="label">Photos of the area <span className="font-normal text-slate-500">(optional, up to {max}{max < MAX_PHOTOS ? " more" : ""})</span></div>
      <div className="grid grid-cols-5 gap-2">
        {photos.map((p, i) => (
          <button key={p.id} type="button" disabled={locked} onClick={() => remove(p)} aria-label={`Remove photo ${i + 1}`} className="relative aspect-square overflow-hidden rounded-xl bg-slate-100">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.url} alt="" className="h-full w-full object-cover" />
            <span aria-hidden="true" className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-ink text-white">
              <svg width="9" height="9" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="3"><path d="M4 4l12 12M16 4L4 16" /></svg>
            </span>
          </button>
        ))}
        {photos.length < max && (
          <button
            type="button"
            disabled={locked}
            onClick={() => fileRef.current?.click()}
            className={`flex items-center justify-center rounded-xl border-[1.5px] border-dashed border-slate-400 bg-white font-semibold text-brand-600 ${empty ? "col-span-5 min-h-[52px] gap-2 text-sm" : "aspect-square flex-col gap-0.5 text-xs"}`}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
            {reading ? "Adding…" : empty ? "Add photos" : "Add"}
          </button>
        )}
      </div>
      <p className="hint">Take one now or pick from your gallery. Daylight works best.</p>
      {error && <p className="mt-1 text-[13px] text-red-600" role="alert">{error}</p>}
      <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" tabIndex={-1} aria-hidden="true" onChange={(e) => onPick(e.target.files)} />
    </div>
  );
}
