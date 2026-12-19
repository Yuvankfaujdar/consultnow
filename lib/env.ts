function req(name: string) {
  // Trim: a value pasted into Vercel often carries a stray space or newline,
  // which makes Razorpay answer "Authentication failed".
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return v;
}

export const env = {
  appUrl: () => (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  platformName: () => process.env.NEXT_PUBLIC_PLATFORM_NAME ?? "ConsultNow",
  adminEmails: () =>
    (process.env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  supabaseUrl: () => req("NEXT_PUBLIC_SUPABASE_URL"),
  supabaseAnonKey: () => req("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
  supabaseServiceKey: () => req("SUPABASE_SERVICE_ROLE_KEY"),
  razorpayKeyId: () => req("RAZORPAY_KEY_ID"),
  razorpayKeySecret: () => req("RAZORPAY_KEY_SECRET"),
  razorpayWebhookSecret: () => req("RAZORPAY_WEBHOOK_SECRET"),
  payoutHoldHours: () => Number(process.env.PAYOUT_HOLD_HOURS ?? 24),
  googleClientId: () => req("GOOGLE_CLIENT_ID"),
  googleClientSecret: () => req("GOOGLE_CLIENT_SECRET"),
  cronSecret: () => req("CRON_SECRET"),
};

/** Which integrations are configured (for the settings page). */
export function configStatus() {
  const has = (k: string) => Boolean(process.env[k]);
  return {
    supabase: has("NEXT_PUBLIC_SUPABASE_URL") && has("SUPABASE_SERVICE_ROLE_KEY"),
    razorpay: has("RAZORPAY_KEY_ID") && has("RAZORPAY_KEY_SECRET"),
    razorpayWebhook: has("RAZORPAY_WEBHOOK_SECRET"),
    razorpayLive: (process.env.RAZORPAY_KEY_ID ?? "").trim().startsWith("rzp_live_"),
    google: has("GOOGLE_CLIENT_ID") && has("GOOGLE_CLIENT_SECRET"),
    admins: env.adminEmails().length > 0,
    cron: has("CRON_SECRET"),
  };
}
