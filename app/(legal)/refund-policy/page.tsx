import Link from "next/link";
import { env } from "@/lib/env";
import { legal } from "@/lib/legal";

export const metadata = { title: "Refund and cancellation policy" };

export default function RefundPolicy() {
  const name = env.platformName();
  const h = legal.cancelCutoffHours;
  return (
    <>
      <h1>Refund and cancellation policy</h1>
      <p>This policy applies to every consultation booked and paid for on {name}.</p>

      <h2>If you cancel</h2>
      <ul>
        <li><strong>{h} hours or more before the start time:</strong> you get a full refund.</li>
        <li><strong>Less than {h} hours before the start time:</strong> no refund, but you can move the consultation to another available time once, free of charge.</li>
        <li><strong>You don&apos;t join the call:</strong> no refund, because the doctor kept that time for you.</li>
      </ul>

      <h2>Full refund, whatever the timing</h2>
      <ul>
        <li>The doctor cancels, or doesn&apos;t join within 15 minutes of the start time.</li>
        <li>The consultation can&apos;t take place because of a technical problem on our side or the doctor&apos;s.</li>
        <li>You were charged twice, or charged the wrong amount.</li>
      </ul>

      <h2>How to cancel or reschedule</h2>
      <p>
        Email <a href={`mailto:${legal.email}`}>{legal.email}</a>
        {legal.phone ? <> or call/WhatsApp {legal.phone}</> : null} with your name and booking time. You can also reply to your booking
        confirmation email.
      </p>

      <h2>When you get your money</h2>
      <p>
        Refunds go back to the payment method you used (UPI, card or net banking) and usually reach you within {legal.refundDays} after we
        approve them. We don&apos;t charge any fee for refunds.
      </p>

      <h2>Questions</h2>
      <p>See the <Link href="/contact">contact page</Link>.</p>
    </>
  );
}
