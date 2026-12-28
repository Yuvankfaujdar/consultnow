import { NextResponse } from "next/server";
import { availableSlots, loadDoctorAndType, openDates } from "@/lib/booking";

export const dynamic = "force-dynamic";

/** Start times on `date`, or the dates that have any when `date` is left out. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const doctorId = u.searchParams.get("doctor") ?? "";
  const typeId = u.searchParams.get("type") ?? "";
  const date = u.searchParams.get("date");
  const minutes = Number(u.searchParams.get("minutes")) || undefined;
  if (date !== null && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: "Invalid date" }, { status: 400 });
  try {
    const { doctor, type } = await loadDoctorAndType(doctorId, typeId);
    if (date === null) return NextResponse.json({ dates: await openDates(doctor, type, minutes), timezone: doctor.timezone });
    const slots = await availableSlots(doctor, type, date, minutes);
    return NextResponse.json({ slots: slots.map((s) => s.toISOString()), timezone: doctor.timezone });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
