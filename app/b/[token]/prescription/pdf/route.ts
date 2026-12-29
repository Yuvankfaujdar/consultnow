import { NextResponse } from "next/server";
import { bookingByToken, isUnlocked, sentPrescription } from "@/lib/prescriptions";
import { pdfResponse } from "@/lib/prescription-pdf";

export const runtime = "nodejs";

export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const b = await bookingByToken(token);
  if (!b) return new Response("Not found", { status: 404 });
  if (!(await isUnlocked(b))) return NextResponse.redirect(new URL(`/b/${token}/prescription`, req.url));
  const rx = await sentPrescription(b.id);
  return rx ? pdfResponse(rx) : new Response("Not found", { status: 404 });
}
