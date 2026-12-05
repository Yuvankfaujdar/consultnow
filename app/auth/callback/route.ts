import { NextResponse } from "next/server";
import { authClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";

/** Handles links from invite and password-reset emails. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const code = u.searchParams.get("code");
  const next = u.searchParams.get("next") ?? "/auth/set-password";
  if (code) {
    const supabase = await authClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return NextResponse.redirect(`${env.appUrl()}/login?error=${encodeURIComponent(error.message)}`);
  }
  return NextResponse.redirect(`${env.appUrl()}${next.startsWith("/") ? next : "/"}`);
}
