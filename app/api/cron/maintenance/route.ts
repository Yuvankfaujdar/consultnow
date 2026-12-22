import { NextResponse } from "next/server";
import { runMaintenance } from "@/lib/booking";
import { deleteAbandonedPhotos } from "@/lib/photos";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Vercel Cron calls this daily with "Authorization: Bearer $CRON_SECRET". */
export async function GET(req: Request) {
  if (req.headers.get("authorization") !== `Bearer ${env.cronSecret()}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const report = await runMaintenance();
  const photosCleared = await deleteAbandonedPhotos().catch((e) => {
    console.error("photo cleanup failed", e);
    return null;
  });
  return NextResponse.json({ ...report, photosCleared });
}
