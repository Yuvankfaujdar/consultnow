import type { Booking } from "@/lib/types";

export const MAX_PHOTOS = 5;
/** Five of these fit in one request (the host's limit is 4.5 MB). */
export const MAX_PHOTO_BYTES = 800_000;

/** Video calls can run a little late; the Join button stays up just as long. */
const VIDEO_GRACE_MS = 30 * 60_000;
/** A walk-in's booked time is when they were added, and clinic queues run late. */
const CLINIC_GRACE_MS = 12 * 3600_000;

/** Whether the patient can still send photos from their booking page: until the consultation is over. */
export function canAddPhotos(b: Pick<Booking, "status" | "visit_status" | "mode" | "ends_at">, now = Date.now()) {
  if (b.status !== "confirmed" || b.visit_status === "done" || b.visit_status === "no_show") return false;
  return now < new Date(b.ends_at).getTime() + (b.mode === "in_clinic" ? CLINIC_GRACE_MS : VIDEO_GRACE_MS);
}

export const photoCountLabel = (n: number) => `${n} photo${n === 1 ? "" : "s"}`;
