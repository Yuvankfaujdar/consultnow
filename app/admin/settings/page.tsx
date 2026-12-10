import { configStatus, env } from "@/lib/env";
import { googleConnection } from "@/lib/google";
import { ActionForm, Submit } from "@/components/ActionForm";
import { Badge, PageHeader, Section } from "@/components/ui";
import { disconnectGoogleAction } from "@/app/actions";

function Check({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-xs ${ok ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>{ok ? "✓" : "!"}</span>
      <span>{children}</span>
    </li>
  );
}

export default async function Settings({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  const { google: msg } = await searchParams;
  const cfg = configStatus();
  const google = cfg.google ? await googleConnection().catch(() => null) : null;
  const app = env.appUrl();

  return (
    <>
      <PageHeader title="Settings" />
      <div className="space-y-6">
        <Section title="Google account" sub="Creates each doctor's calendar, the Meet links and the invite emails.">
          {msg && (
            <p className={`mb-4 rounded-xl px-3.5 py-2.5 text-sm ${msg === "connected" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
              {msg === "connected" ? "Google connected." : msg}
            </p>
          )}
          {google ? (
            <div className="flex flex-wrap items-center gap-3">
              <Badge color="green">Connected</Badge>
              <span className="text-sm">{google.email}</span>
              <a href="/api/google/connect" className="btn-secondary btn-sm">Reconnect</a>
              <ActionForm action={disconnectGoogleAction} confirm="Disconnect Google? New bookings won't get Meet links until you reconnect.">
                <Submit className="btn-danger btn-sm">Disconnect</Submit>
              </ActionForm>
            </div>
          ) : cfg.google ? (
            <a href="/api/google/connect" className="btn-primary">Connect Google account</a>
          ) : (
            <p className="text-sm text-amber-800">Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET first (steps below).</p>
          )}
          <details className="mt-5 text-sm text-slate-600">
            <summary className="cursor-pointer font-medium text-slate-800">One-time Google Cloud setup</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li>At console.cloud.google.com create a project, then enable <b>Google Calendar API</b> and <b>Google Meet REST API</b>.</li>
              <li>OAuth consent screen: type <b>External</b>, add your email as a test user, then click <b>Publish app</b> (status “In production”). Without publishing, Google signs you out after 7 days. You don’t need Google’s review because only you sign in. Click past the “unverified app” warning once.</li>
              <li>Credentials → Create OAuth client → <b>Web application</b>. Authorised redirect URI: <code className="rounded bg-slate-100 px-1">{app}/api/google/callback</code></li>
              <li>Put the client id and secret in your environment variables, redeploy, then click Connect above.</li>
            </ol>
          </details>
        </Section>

        <Section title="Razorpay" sub="Patients pay into your Razorpay account. You pay each doctor's share yourself from the Payouts page.">
          <ul className="space-y-2 text-sm">
            <Check ok={cfg.razorpay}>API keys {cfg.razorpay && (cfg.razorpayLive ? <Badge color="green">Live mode</Badge> : <Badge color="amber">Test mode</Badge>)}</Check>
            <Check ok={cfg.razorpayWebhook}>Webhook secret</Check>
          </ul>
          <details className="mt-5 text-sm text-slate-600">
            <summary className="cursor-pointer font-medium text-slate-800">Razorpay setup</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li>Dashboard → Account &amp; Settings → API keys: put the key id and secret in RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET.</li>
              <li>Webhooks → Add: URL <code className="rounded bg-slate-100 px-1">{app}/api/razorpay/webhook</code>, events <b>payment.authorized</b>, <b>payment.captured</b>, <b>order.paid</b>. Copy its secret into RAZORPAY_WEBHOOK_SECRET.</li>
              <li>Payment capture: set to <b>automatic</b>.</li>
              <li>Doctors&apos; shares become payable {env.payoutHoldHours()} hours after each consultation (change with PAYOUT_HOLD_HOURS). Pay them by UPI or bank transfer, daily or weekly, then record each payment on the Payouts page.</li>
              <li>Optional, later: Razorpay Route can pay doctors automatically. Add a doctor&apos;s <code>acc_…</code> id on their page and their payouts switch to Route.</li>
            </ol>
          </details>
        </Section>

        <Section title="Other settings">
          <ul className="space-y-2 text-sm">
            <Check ok={cfg.supabase}>Database (Supabase)</Check>
            <Check ok={cfg.admins}>Admin emails: {env.adminEmails().join(", ") || "none"}</Check>
            <Check ok={cfg.cron}>Daily maintenance job secret (CRON_SECRET)</Check>
          </ul>
        </Section>
      </div>
    </>
  );
}
