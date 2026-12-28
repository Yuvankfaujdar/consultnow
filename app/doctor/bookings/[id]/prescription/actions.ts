"use server";

import { track } from "@/lib/analytics";
import { BusinessError } from "@/lib/booking";
import { ownBooking, saveDraft, saveLetterhead, saveTemplate, sendPrescription, type Letterhead } from "@/lib/prescriptions";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

/** Doesn't revalidate: the editor holds the latest content, and loads the page afresh after sending. */
async function forBooking<T>(id: string, fn: (own: NonNullable<Awaited<ReturnType<typeof ownBooking>>>) => Promise<T>): Promise<Result<T>> {
  const own = await ownBooking(id); // redirects anyone who isn't the doctor
  if (!own) return { ok: false, error: "Consultation not found" };
  try {
    const data = await fn(own);
    return { ok: true, data };
  } catch (e) {
    const issue = (e as { issues?: { message: string }[] }).issues?.[0]?.message;
    if (e instanceof BusinessError || issue) return { ok: false, error: issue ?? (e as Error).message };
    console.error("prescription failed", (e as Error).message);
    return { ok: false, error: "Something went wrong. Nothing was sent. Please try again." };
  }
}

/** Runs by itself while the doctor types. */
export async function saveDraftAction(id: string, content: unknown) {
  return forBooking(id, async ({ b }) => { await saveDraft(b, content); return true; });
}

export async function saveSignatureAction(id: string, l: Letterhead) {
  return forBooking(id, async ({ v }) => { await saveLetterhead(v.doctorId, l); return true; });
}

export async function saveTemplateAction(id: string, name: string, content: unknown) {
  return forBooking(id, async ({ v }) => { await saveTemplate(v.doctorId, name, content); return true; });
}

export async function sendAction(id: string, content: unknown, replaces: string | null, checked: boolean) {
  return forBooking(id, async ({ b, v }) => {
    if (!checked) throw new BusinessError("Tick the box to say you have checked it");
    await sendPrescription(b, content, replaces);
    track("Prescription Sent", v.userId, { doctor_id: v.doctorId, correction: Boolean(replaces) });
    return true;
  });
}
