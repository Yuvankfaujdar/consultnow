import { doctorCopy } from "@/lib/prescriptions";
import { pdfResponse } from "@/lib/prescription-pdf";

export const runtime = "nodejs";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const rx = await doctorCopy((await params).id);
  return rx ? pdfResponse(rx) : new Response("Not found", { status: 404 });
}
