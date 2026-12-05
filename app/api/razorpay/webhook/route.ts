import { NextResponse } from "next/server";
import { db } from "@/lib/supabase/admin";
import { confirmPaymentForOrder } from "@/lib/booking";
import { verifyWebhookSignature } from "@/lib/razorpay";

/**
 * Razorpay webhook. Subscribe to: payment.authorized, payment.captured, order.paid.
 * URL: {APP_URL}/api/razorpay/webhook
 */
export async function POST(req: Request) {
  const raw = await req.text();
  const sig = req.headers.get("x-razorpay-signature") ?? "";
  if (!verifyWebhookSignature(raw, sig)) return NextResponse.json({ error: "bad signature" }, { status: 400 });

  const evt = JSON.parse(raw) as {
    event: string;
    payload: { payment?: { entity: { id: string; order_id: string } } };
  };
  const eventId = req.headers.get("x-razorpay-event-id") ?? `${evt.event}:${evt.payload.payment?.entity.id ?? Date.now()}`;

  const ins = await db().from("payment_events").insert({ id: eventId, event: evt.event, payload: evt });
  if (ins.error?.code === "23505") return NextResponse.json({ ok: true, duplicate: true });

  const p = evt.payload.payment?.entity;
  if (p?.order_id && ["payment.authorized", "payment.captured", "order.paid"].includes(evt.event)) {
    try {
      await confirmPaymentForOrder(p.order_id, p.id);
    } catch (e) {
      console.error("webhook confirm failed", eventId, e);
      // 200 so Razorpay does not retry forever on a business error (e.g. slot taken → refunded).
    }
  }
  return NextResponse.json({ ok: true });
}
