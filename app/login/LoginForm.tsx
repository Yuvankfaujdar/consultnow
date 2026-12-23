"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { browserClient } from "@/lib/supabase/browser";
import { Spinner } from "@/components/Spinner";
import { startNavProgress } from "@/components/NavProgress";
import { forgetUser, identify, track } from "@/lib/track";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(
    params.get("error") === "not-allowed" ? { error: "This account has no access yet. Ask the admin to send you an invite." } : params.get("error") ? { error: params.get("error")! } : null,
  );

  useEffect(forgetUser, []); // signing out lands here

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const { data, error } = await browserClient().auth.signInWithPassword({ email, password });
    if (error) {
      setBusy(false);
      return setMsg({ error: error.message });
    }
    identify(data.user.id);
    track("Signed In");
    // Stay in the "Signing in…" state until the dashboard has loaded.
    setMsg({ ok: "Signed in. Opening your dashboard…" });
    startNavProgress();
    const next = params.get("next");
    router.replace(next && next.startsWith("/") ? next : "/admin");
    router.refresh();
  }

  async function reset() {
    if (!email) return setMsg({ error: "Enter your email first" });
    setBusy(true);
    const { error } = await browserClient().auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/callback?next=/auth/set-password`,
    });
    setBusy(false);
    setMsg(error ? { error: error.message } : { ok: "Check your email for a link to set a new password." });
  }

  return (
    <form onSubmit={signIn} className="space-y-4 rounded-[24px] bg-white p-6 shadow-lift sm:p-7">
      <div>
        <label className="label" htmlFor="login-email">Email</label>
        <input id="login-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
      </div>
      <div>
        <label className="label" htmlFor="login-pw">Password</label>
        <input id="login-pw" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
      </div>
      {msg?.error && <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{msg.error}</p>}
      {msg?.ok && <p className="rounded-xl bg-brand-50 px-3.5 py-2.5 text-sm text-brand-700">{msg.ok}</p>}
      <button className="btn-primary w-full rounded-[14px] py-3.5 text-base" disabled={busy} aria-busy={busy}>
        {busy ? (
          <>
            <Spinner /> Signing in…
          </>
        ) : (
          "Sign in"
        )}
      </button>
      <button type="button" onClick={reset} className="w-full text-center text-sm text-slate-500 hover:text-slate-800">Forgot password?</button>
    </form>
  );
}
