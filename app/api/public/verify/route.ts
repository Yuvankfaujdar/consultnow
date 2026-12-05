import { NextResponse } from "next/server";
import { confirmPaymentForOrder } from "@/lib/booking";
import { verifyCheckoutSignature } from "@/lib/razorpay";

/** Called by the browser right after Razorpay Checkout succeeds. The webhook is the backup. */
export async function POST(req: Request) {
  const body = (await req.json()) as {
    razorpay_order_id?: string;
    razorpay_payment_id?: string;
    razorpay_signature?: string;
  };
  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: sig } = body;
  if (!orderId || !paymentId || !sig || !verifyCheckoutSignature(orderId, paymentId, sig)) {
    return NextResponse.json({ error: "Payment could not be verified" }, { status: 400 });
  }
  try {
    await confirmPaymentForOrder(orderId, paymentId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 409 });
  }
}
