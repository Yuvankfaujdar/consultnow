import { NextResponse } from "next/server";
import { BusinessError } from "@/lib/booking";
import { saveBookingPhotos } from "@/lib/photos";

export async function POST(req: Request) {
  try {
    const fd = await req.formData();
    const files = fd.getAll("photo").filter((f): f is File => f instanceof File);
    await saveBookingPhotos(String(fd.get("token") ?? ""), files);
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof BusinessError) return NextResponse.json({ error: e.message }, { status: 409 });
    console.error("photo upload failed", e);
    return NextResponse.json({ error: "Couldn't add your photos" }, { status: 500 });
  }
}
