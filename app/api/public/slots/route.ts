import { NextResponse } from "next/server";
import { availableSlots, loadDoctorAndType } from "@/lib/booking";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const u = new URL(req.url);
  const doctorId = u.searchParams.get("doctor") ?? "";
  const typeId = u.searchParams.get("type") ?? "";
  const date = u.searchParams.get("date") ?? "";
  const minutes = u.searchParams.get("minutes");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: "Invalid date" }, { status: 400 });
  try {
    const { doctor, type } = await loadDoctorAndType(doctorId, typeId);
    const slots = await availableSlots(doctor, type, date, minutes ? Number(minutes) : undefined);
    return NextResponse.json({ slots: slots.map((s) => s.toISOString()), timezone: doctor.timezone });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
