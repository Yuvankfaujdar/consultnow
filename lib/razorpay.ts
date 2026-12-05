import "server-only";
import crypto from "node:crypto";
import { env } from "@/lib/env";

const API = "https://api.razorpay.com/v1";

async function rzp<T>(method: string, path: string, body?: unknown): Promise<T> {
  const auth = Buffer.from(`${env.razorpayKeyId()}:${env.razorpayKeySecret()}`).toString("base64");
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = json?.error?.description ?? `Razorpay ${method} ${path} failed (${res.status})`;
    throw new Error(msg);
  }
  return json as T;
}

export type RzpOrder = { id: string; amount: number; currency: string; status: string };
export type RzpPayment = { id: string; order_id: string; amount: number; status: string; email?: string };
export type RzpTransfer = { id: string; on_hold: boolean; amount: number; recipient: string };

export function createOrder(amountPaise: number, receipt: string, notes: Record<string, string>) {
  return rzp<RzpOrder>("POST", "/orders", { amount: amountPaise, currency: "INR", receipt, notes });
}

export function fetchPayment(paymentId: string) {
  return rzp<RzpPayment>("GET", `/payments/${paymentId}`);
}

/**
 * Route: moves the doctor's share to their linked account, held until released.
 * Holding lets you refund a patient if the consultation does not happen.
 */
export async function transferToDoctor(paymentId: string, accountId: string, amountPaise: number, notes: Record<string, string>) {
  const res = await rzp<{ items?: RzpTransfer[] } & Partial<RzpTransfer>>("POST", `/payments/${paymentId}/transfers`, {
    transfers: [{ account: accountId, amount: amountPaise, currency: "INR", on_hold: 1, notes }],
  });
  const t = res.items?.[0] ?? (res.id ? (res as RzpTransfer) : undefined);
  if (!t) throw new Error("Razorpay did not return a transfer");
  return t;
}

export function releaseTransfer(transferId: string) {
  return rzp<RzpTransfer>("PATCH", `/transfers/${transferId}`, { on_hold: 0 });
}

/** Full refund. reverse_all pulls back any transfer made to the doctor first. */
export function refundPayment(paymentId: string, notes: Record<string, string>) {
  return rzp<{ id: string; status: string }>("POST", `/payments/${paymentId}/refund`, {
    speed: "normal",
    reverse_all: 1,
    notes,
  });
}

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** Verifies the signature Razorpay Checkout returns to the browser. */
export function verifyCheckoutSignature(orderId: string, paymentId: string, signature: string) {
  const expected = crypto.createHmac("sha256", env.razorpayKeySecret()).update(`${orderId}|${paymentId}`).digest("hex");
  return safeEqual(expected, signature);
}

/** Verifies a webhook body against the X-Razorpay-Signature header. */
export function verifyWebhookSignature(rawBody: string, signature: string) {
  const expected = crypto.createHmac("sha256", env.razorpayWebhookSecret()).update(rawBody).digest("hex");
  return safeEqual(expected, signature);
}
