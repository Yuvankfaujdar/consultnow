import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { createBooking } from "@/lib/booking";

export async function POST(req: Request) {
  try {
    const result = await createBooking(await req.json());
    return NextResponse.json({
      bookingId: result.booking.id,
      token: result.booking.access_token,
      free: result.free,
      checkout: result.free ? null : result.checkout,
    });
  } catch (e) {
    const msg = e instanceof ZodError ? e.issues[0]?.message ?? "Please check the form" : (e as Error).message;
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
