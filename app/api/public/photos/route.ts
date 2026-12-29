import { NextResponse } from "next/server";
import { BusinessError } from "@/lib/booking";
import { addBookingPhotos, saveBookingPhotos } from "@/lib/photos";

export async function POST(req: Request) {
  try {
    const fd = await req.formData();
    const files = fd.getAll("photo").filter((f): f is File => f instanceof File);
    // "add" comes from the booking page and adds to what was sent; the booking form replaces it.
    const save = fd.get("add") === "1" ? addBookingPhotos : saveBookingPhotos;
    const count = await save(String(fd.get("token") ?? ""), files);
    return NextResponse.json({ ok: true, count });
  } catch (e) {
    if (e instanceof BusinessError) return NextResponse.json({ error: e.message }, { status: 409 });
    console.error("photo upload failed", e);
    return NextResponse.json({ error: "Couldn't add your photos" }, { status: 500 });
  }
}
