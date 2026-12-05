import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { BusinessError, createBooking } from "@/lib/booking";

export async function POST(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
  try {
    const result = await createBooking(await req.json(), { ip });
    return NextResponse.json({
      bookingId: result.booking.id,
      token: result.booking.access_token,
      free: result.free,
      checkout: result.free ? null : result.checkout,
    });
  } catch (e) {
    if (e instanceof ZodError) return NextResponse.json({ error: e.issues[0]?.message ?? "Please check the form" }, { status: 400 });
    if (e instanceof BusinessError || (e as Error).message.startsWith("Choose between")) {
      return NextResponse.json({ error: (e as Error).message }, { status: 409 });
    }
    console.error("book failed", e);
    return NextResponse.json({ error: "Something went wrong. Please try again in a moment." }, { status: 500 });
  }
}
