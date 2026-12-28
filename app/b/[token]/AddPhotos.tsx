"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PatientPhotos, type PatientPhoto } from "@/components/PatientPhotos";
import { Spinner } from "@/components/Spinner";
import { MAX_PHOTOS, photoCountLabel } from "@/lib/photo-limits";

/** Shows how many photos were sent, never the photos: this page opens for anyone with the link. */
export function AddPhotos({ token, sent }: { token: string; sent: number }) {
  const router = useRouter();
  const [photos, setPhotos] = useState<PatientPhoto[]>([]);
  const [total, setTotal] = useState(sent);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const room = MAX_PHOTOS - total;

  async function send() {
    setErr("");
    setBusy(true);
    const fd = new FormData();
    fd.set("token", token);
    fd.set("add", "1");
    photos.forEach((p, i) => fd.append("photo", p.blob, `${i + 1}.jpg`));
    try {
      const res = await fetch("/api/public/photos", { method: "POST", body: fd }).catch(() => null);
      const j = await res?.json().catch(() => null);
      if (!res?.ok) throw new Error(j?.error ?? "Couldn't send your photos. Check your connection and try again.");
      photos.forEach((p) => URL.revokeObjectURL(p.url));
      setPhotos([]);
      setTotal(j.count);
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-3.5 rounded-card bg-white p-5">
      <div>
        <h2 className="font-semibold">Photos for your doctor</h2>
        <p className="mt-1 text-[13px] text-slate-500">Only your doctor can open these. They aren&apos;t shown on this page.</p>
      </div>
      {total > 0 && (
        <p role="status" className="rounded-xl bg-brand-50 px-3.5 py-2.5 text-sm font-semibold text-brand-700">
          {photoCountLabel(total)} sent{room === 0 ? ". That's the most you can add." : ""}
        </p>
      )}
      {room > 0 && <PatientPhotos photos={photos} onChange={setPhotos} disabled={busy} max={room} />}
      {err && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{err}</p>}
      {photos.length > 0 && (
        <button type="button" onClick={send} disabled={busy} className="btn-primary min-h-[50px] w-full rounded-[14px] text-base">
          {busy ? <><Spinner /> Sending…</> : `Send ${photoCountLabel(photos.length)}`}
        </button>
      )}
    </section>
  );
}
