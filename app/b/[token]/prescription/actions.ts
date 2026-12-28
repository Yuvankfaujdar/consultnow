"use server";

import { revalidatePath } from "next/cache";
import { BusinessError } from "@/lib/booking";
import { unlock } from "@/lib/prescriptions";
import type { ActionResult } from "@/components/ActionForm";

export async function unlockAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const token = String(fd.get("token") ?? "");
  try {
    await unlock(token, String(fd.get("digits") ?? "").trim());
  } catch (e) {
    if (e instanceof BusinessError) return { error: e.message };
    console.error("prescription unlock failed", (e as Error).message);
    return { error: "Something went wrong. Please try again." };
  }
  revalidatePath(`/b/${token}/prescription`);
  return null;
}
