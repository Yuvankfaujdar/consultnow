"use client";

import { useState } from "react";
import { ActionForm, Submit } from "@/components/ActionForm";
import { setTemporaryPassword } from "@/app/actions";

function generate() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

/** Admin sets a temporary password for a doctor's login (no email needed). */
export function TempPasswordForm({ doctorId, email }: { doctorId: string; email: string }) {
  const [pw, setPw] = useState("");
  return (
    <ActionForm action={setTemporaryPassword} className="mt-4 space-y-2 border-t border-slate-100 pt-4">
      <input type="hidden" name="doctor_id" value={doctorId} />
      <label className="label" htmlFor={`tp-${doctorId}`}>Or create login with a temporary password</label>
      <p className="hint -mt-1">For {email}. No email is sent; share the password with the doctor yourself.</p>
      <div className="flex gap-2">
        <input
          id={`tp-${doctorId}`}
          name="temp_password"
          className="input font-mono"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          minLength={8}
          autoComplete="off"
          placeholder="At least 8 characters"
        />
        <button type="button" className="btn-secondary btn-sm shrink-0" onClick={() => setPw(generate())}>
          Generate
        </button>
      </div>
      <Submit className="btn-secondary btn-sm" pendingText="Creating…">Create login</Submit>
    </ActionForm>
  );
}
