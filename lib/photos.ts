import "server-only";
import { db, must } from "@/lib/supabase/admin";
import { BusinessError } from "@/lib/booking";
import { canAddPhotos, MAX_PHOTOS, MAX_PHOTO_BYTES } from "@/lib/photo-limits";
import type { Booking } from "@/lib/types";

const BUCKET = "booking-photos";
/** How long a doctor's photo links work before the page has to be reloaded. */
const LINK_SECONDS = 3600;
/** The booking form can only replace a booking's photos while the patient is booking. */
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

  const paths = await upload(b.id, files);
  must(await db().from("bookings").update({ photo_paths: paths }).eq("id", b.id));
  if (b.photo_paths.length) await db().storage.from(BUCKET).remove(b.photo_paths);
  return paths.length;
}

/** Adds photos from the patient's booking page, up to the end of the consultation. Returns how many there are now. */
export async function addBookingPhotos(token: string, files: File[]) {
  if (!/^[a-f0-9]{32}$/.test(token)) throw new BusinessError("Booking not found");
  if (!files.length) throw new BusinessError("Choose a photo first");
  const b = must(
    await db().from("bookings").select("id, status, visit_status, mode, ends_at, photo_paths").eq("access_token", token).maybeSingle(),
  ) as Pick<Booking, "id" | "status" | "visit_status" | "mode" | "ends_at" | "photo_paths"> | null;
  if (!b) throw new BusinessError("Booking not found");
  if (!canAddPhotos(b)) throw new BusinessError("Photos can't be added to this booking any more");
  if (b.photo_paths.length + files.length > MAX_PHOTOS) {
    throw new BusinessError(`You can send up to ${MAX_PHOTOS} photos, and you have already sent ${b.photo_paths.length}. Reload the page and try again.`);
  }

  const added = await upload(b.id, files);
  const all = [...b.photo_paths, ...added];
  // Only if nothing else changed the photos meanwhile, so two uploads at once can't lose or exceed any.
  const saved = await db().from("bookings").update({ photo_paths: all })
    .eq("id", b.id).eq("photo_paths", `{${b.photo_paths.join(",")}}`).select("id");
  if (saved.error || !saved.data.length) {
    await db().storage.from(BUCKET).remove(added);
    if (saved.error) throw new Error(saved.error.message);
    throw new BusinessError("Your photos changed in another window. Reload the page and try again.");
  }
  return all.length;
}

/** Checks and stores the files, all or none. Returns their paths. */
async function upload(bookingId: string, files: File[]) {
  const images: Buffer[] = [];
  for (const f of files) {
    if (f.size > MAX_PHOTO_BYTES) throw new BusinessError("One of the photos is too large");
    const bytes = Buffer.from(await f.arrayBuffer());
    if (!isJpeg(bytes)) throw new BusinessError("One of the photos couldn't be read. Try another one.");
    images.push(bytes);
  }
  const bucket = db().storage.from(BUCKET);
  const paths = images.map(() => `${bookingId}/${crypto.randomUUID()}.jpg`);
  const uploads = await Promise.all(images.map((bytes, i) => bucket.upload(paths[i], bytes, { contentType: "image/jpeg" })));
  const failed = uploads.find((u) => u.error);
  if (failed) {
    await bucket.remove(paths);
    throw new Error(failed.error!.message);
  }
  return paths;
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
