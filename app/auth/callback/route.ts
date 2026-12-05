import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { authClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";

/**
 * Handles links from invite and password-reset emails. Supabase may send either a
 * PKCE `code`, a `token_hash` + `type`, or tokens in the URL #fragment (handled by
 * the set-password page in the browser).
 */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const next = u.searchParams.get("next") ?? "/auth/set-password";
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/";
  const supabase = await authClient();
  const fail = (m: string) => NextResponse.redirect(`${env.appUrl()}/login?error=${encodeURIComponent(m)}`);

  const code = u.searchParams.get("code");
  const tokenHash = u.searchParams.get("token_hash");
  const type = u.searchParams.get("type") as EmailOtpType | null;
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return fail(error.message);
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (error) return fail(error.message);
  }
  return NextResponse.redirect(`${env.appUrl()}${safeNext}`);
}
