import Link from "next/link";
import { env } from "@/lib/env";
import { legal } from "@/lib/legal";

export const metadata = { title: "Terms of use" };

export default function Terms() {
  const name = env.platformName();
  return (
    <>
      <h1>Terms of use</h1>
      <p>
        These terms apply to {legal.website} and the {name} service (&quot;{name}&quot;, &quot;we&quot;, &quot;us&quot;), run by {legal.entity},{" "}
        {legal.address}. By booking a consultation or using the site you agree to them.
      </p>

      <h2>What {name} does</h2>
      <p>
        {name} is a booking and payment platform. It lets patients book and pay for online video consultations with independent doctors,
        and gives doctors tools to manage their consultations. The consultation itself, including any advice, diagnosis or prescription,
        is provided by the doctor, who is solely responsible for it. {name} does not provide medical advice.
      </p>

      <h2>Doctors</h2>
      <ul>
        <li>Every doctor on {name} must hold a valid registration with the National Medical Commission or a State Medical Council. Their registration number is shown on their booking page.</li>
        <li>Consultations are carried out in line with India&apos;s Telemedicine Practice Guidelines. A doctor may decide that a video consultation is not suitable and ask you to see a doctor in person.</li>
      </ul>

      <h2>Not for emergencies</h2>
      <p>Do not use {name} for a medical emergency. In an emergency, call 112 or go to the nearest hospital.</p>

      <h2>Booking and payment</h2>
      <ul>
        <li>By booking you consent to a video consultation with the doctor you chose, and to sharing the details and any photos you add with that doctor.</li>
        <li>You pay the price shown on the doctor&apos;s booking page, in Indian rupees, before the consultation. Payments are processed securely by Razorpay; we never see or store your card details.</li>
        <li>An unpaid booking holds the time for 5 minutes and is then released.</li>
        <li>After payment you receive a confirmation and a Google Meet link by email.</li>
        <li>Per-minute consultations are charged for the number of minutes you choose when booking.</li>
      </ul>

      <h2>Cancellations and refunds</h2>
      <p>See our <Link href="/refund-policy">refund and cancellation policy</Link>.</p>

      <h2>Your responsibilities</h2>
      <ul>
        <li>Give accurate details, including your name, age, phone number and email.</li>
        <li>Join the call on time from a device with a working camera, microphone and internet connection.</li>
        <li>Book for yourself, or for someone you are legally allowed to act for, such as your child.</li>
        <li>Do not misuse the site, record a consultation without the doctor&apos;s consent, or try to access other people&apos;s data.</li>
      </ul>

      <h2>Liability</h2>
      <p>
        {name} is not responsible for the medical advice given by a doctor. To the extent the law allows, our total liability to you for any
        booking is limited to the amount you paid for that booking. Nothing in these terms limits rights you have under the Consumer
        Protection Act, 2019.
      </p>

      <h2>Privacy</h2>
      <p>How we handle your data is explained in our <Link href="/privacy">privacy policy</Link>.</p>

      <h2>Changes</h2>
      <p>We may update these terms. The version on this page applies to bookings made after the date below.</p>

      <h2>Law and disputes</h2>
      <p>These terms are governed by the laws of India. Courts in Bengaluru, Karnataka have jurisdiction.</p>

      <h2>Contact</h2>
      <p>Questions or complaints: <Link href="/contact">contact us</Link>.</p>
    </>
  );
}
