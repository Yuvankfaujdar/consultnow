import Link from "next/link";

export default function Home() {
  const name = process.env.NEXT_PUBLIC_PLATFORM_NAME ?? "ConsultNow";
  return (
    <div className="min-h-screen bg-gradient-to-b from-brand-50 to-white">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-5">
        <div className="flex items-center gap-2 font-semibold">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-600 text-white">+</span>
          {name}
        </div>
        <Link href="/login" className="btn-secondary btn-sm">Sign in</Link>
      </header>
      <main className="mx-auto max-w-5xl px-4 pb-20 pt-12">
        <h1 className="max-w-2xl text-4xl font-semibold tracking-tight text-slate-900 sm:text-5xl">Online consultations for your practice, ready in a day.</h1>
        <p className="mt-4 max-w-xl text-lg text-slate-600">
          Your own booking page. Patients pick a time, pay by UPI or card, and get a Google Meet link by email. You see every consultation in one place.
        </p>
        <div className="mt-12 grid gap-4 sm:grid-cols-3">
          {[
            ["Your booking link", "Share it on WhatsApp, Instagram or your Google profile. Patients book in under a minute."],
            ["Paid before the call", "Charge per slot or per minute. No more chasing payments after the consultation."],
            ["Meet link, sent for you", "Every booking lands on your Google Calendar with a video link and reminders."],
          ].map(([t, d]) => (
            <div key={t} className="card">
              <h2 className="font-semibold">{t}</h2>
              <p className="mt-1 text-sm text-slate-600">{d}</p>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
