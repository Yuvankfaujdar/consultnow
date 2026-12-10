"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { browserClient } from "@/lib/supabase/browser";
import { Spinner } from "@/components/Spinner";
import { startNavProgress } from "@/components/NavProgress";

export default function SetPassword() {
  const router = useRouter();
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);

  // Invite links can carry the session in the URL fragment (#access_token=…).
  useEffect(() => {
    const h = new URLSearchParams(window.location.hash.slice(1));
    const access_token = h.get("access_token");
    const refresh_token = h.get("refresh_token");
    const sb = browserClient();
    (async () => {
      if (access_token && refresh_token) {
        const { error } = await sb.auth.setSession({ access_token, refresh_token });
        if (error) setErr(error.message);
        window.history.replaceState(null, "", window.location.pathname);
      } else if (h.get("error_description")) {
        setErr(h.get("error_description")!);
      }
      const { data } = await sb.auth.getUser();
      if (!data.user) setErr((e) => e || "This link has expired. Ask the admin to send a new invite, or use “Forgot password” on the sign-in page.");
      setReady(true);
    })();
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 8) return setErr("Use at least 8 characters");
    setBusy(true);
    const { error } = await browserClient().auth.updateUser({ password: pw, data: { must_change_password: false } });
    if (error) {
      setBusy(false);
      return setErr(error.message);
    }
    startNavProgress();
    router.replace("/admin"); // sends doctors and staff on to /doctor
    router.refresh();
  }

  return (
    <div className="grid min-h-screen place-items-center px-4">
      <form onSubmit={save} className="w-full max-w-[400px] space-y-4 rounded-[24px] bg-white p-6 shadow-lift sm:p-7">
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">Set your password</h1>
        <p className="-mt-2 text-[15px] text-slate-500">Choose the password you&apos;ll use to sign in from now on.</p>
        <input className="input" type="password" aria-label="New password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="New password" autoComplete="new-password" />
        {err && <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{err}</p>}
        <button className="btn-primary w-full rounded-[14px] py-3.5 text-base" disabled={busy || !ready}>{busy ? (
            <>
              <Spinner /> Saving…
            </>
          ) : (
            "Save and continue"
          )}</button>
      </form>
    </div>
  );
}
