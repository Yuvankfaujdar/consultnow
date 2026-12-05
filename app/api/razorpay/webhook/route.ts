import { NextResponse } from "next/server";
import { db } from "@/lib/supabase/admin";
import { BusinessError, confirmPaymentForOrder } from "@/lib/booking";
import { verifyWebhookSignature } from "@/lib/razorpay";

/**
 * Razorpay webhook. Subscribe to: payment.authorized, payment.captured, order.paid.
 * URL: {APP_URL}/api/razorpay/webhook
 *
 * Processing is idempotent. An event is recorded only after it was handled, and
 * unexpected errors return 500 so Razorpay retries. The daily job also reconciles
 * paid orders in case every retry fails.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  const sig = req.headers.get("x-razorpay-signature") ?? "";
  if (!verifyWebhookSignature(raw, sig)) return NextResponse.json({ error: "bad signature" }, { status: 400 });

  const evt = JSON.parse(raw) as {
    event: string;
    payload: { payment?: { entity: { id: string; order_id: string } } };
  };
  const p = evt.payload.payment?.entity;
  const eventId = req.headers.get("x-razorpay-event-id") ?? `${evt.event}:${p?.id ?? "none"}`;

  const seen = await db().from("payment_events").select("id").eq("id", eventId).maybeSingle();
  if (seen.data) return NextResponse.json({ ok: true, duplicate: true });

  if (p?.order_id && ["payment.authorized", "payment.captured", "order.paid"].includes(evt.event)) {
    try {
      await confirmPaymentForOrder(p.order_id, p.id);
    } catch (e) {
      if (!(e instanceof BusinessError)) {
        console.error("webhook confirm failed, Razorpay will retry", eventId, e);
        return NextResponse.json({ error: "temporary failure" }, { status: 500 });
      }
      console.warn("webhook business outcome", eventId, (e as Error).message);
    }
  }
  await db().from("payment_events").insert({ id: eventId, event: evt.event, payload: evt });
  return NextResponse.json({ ok: true });
}
