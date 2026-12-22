import "server-only";
import { db, must } from "@/lib/supabase/admin";
import { BusinessError } from "@/lib/booking";
import { MAX_PHOTOS, MAX_PHOTO_BYTES } from "@/lib/photo-limits";
import type { Booking } from "@/lib/types";

const BUCKET = "booking-photos";
/** How long a doctor's photo links work before the page has to be reloaded. */
const LINK_SECONDS = 3600;
/** Photos can only be added while the patient is booking, not later through an old link. */
const UPLOAD_WINDOW_MS = 30 * 60_000;

const isJpeg = (b: Buffer) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

/** Replaces the photos on a booking the patient is making right now. */
export async function saveBookingPhotos(token: string, files: File[]) {
  if (!/^[a-f0-9]{32}$/.test(token)) throw new BusinessError("Booking not found");
  if (files.length > MAX_PHOTOS) throw new BusinessError(`You can add up to ${MAX_PHOTOS} photos`);
  const b = must(
    await db().from("bookings").select("id, status, source, created_at, photo_paths").eq("access_token", token).maybeSingle(),
  ) as Pick<Booking, "id" | "status" | "source" | "created_at" | "photo_paths"> | null;
  if (!b || b.source !== "patient") throw new BusinessError("Booking not found");
  const open = ["pending_payment", "confirmed"].includes(b.status) && Date.now() - new Date(b.created_at).getTime() < UPLOAD_WINDOW_MS;
  if (!open) throw new BusinessError("Photos can't be added to this booking any more");

  const images: Buffer[] = [];
  for (const f of files) {
    if (f.size > MAX_PHOTO_BYTES) throw new BusinessError("One of the photos is too large");
    const bytes = Buffer.from(await f.arrayBuffer());
    if (!isJpeg(bytes)) throw new BusinessError("One of the photos couldn't be read. Try another one.");
    images.push(bytes);
  }

  const bucket = db().storage.from(BUCKET);
  const paths = images.map(() => `${b.id}/${crypto.randomUUID()}.jpg`);
  const uploads = await Promise.all(images.map((bytes, i) => bucket.upload(paths[i], bytes, { contentType: "image/jpeg" })));
  const failed = uploads.find((u) => u.error);
  if (failed) {
    await bucket.remove(paths);
    throw new Error(failed.error!.message);
  }
  must(await db().from("bookings").update({ photo_paths: paths }).eq("id", b.id));
  if (b.photo_paths.length) await bucket.remove(b.photo_paths);
}

/** Temporary links for the doctor's consultation page. */
export async function bookingPhotoLinks(b: Pick<Booking, "photo_paths">): Promise<string[]> {
  if (!b.photo_paths?.length) return [];
  const { data, error } = await db().storage.from(BUCKET).createSignedUrls(b.photo_paths, LINK_SECONDS);
  if (error) {
    console.error("photo links failed", error);
    return [];
  }
  return data.flatMap((d) => (d.signedUrl ? [d.signedUrl] : []));
}

/** Deletes photos from bookings that were never paid for. */
export async function deleteAbandonedPhotos() {
  // Late payments can still revive a booking for three days (see runMaintenance).
  const before = new Date(Date.now() - 4 * 86400_000).toISOString();
  const rows = must(
    await db().from("bookings").select("id, photo_paths").eq("status", "expired").neq("photo_paths", "{}").lt("created_at", before).limit(100),
  ) as Pick<Booking, "id" | "photo_paths">[];
  for (const r of rows) {
    const { error } = await db().storage.from(BUCKET).remove(r.photo_paths);
    if (error) throw new Error(error.message);
    must(await db().from("bookings").update({ photo_paths: [] }).eq("id", r.id));
  }
  return rows.length;
}
