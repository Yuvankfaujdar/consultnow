"use client";

import { useState } from "react";
import { ActionForm, Submit, type FormAction } from "@/components/ActionForm";
import { Avatar } from "@/components/ui";

function generate() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

export type TeamMember = { user_id: string; full_name: string; email: string; created_at: string };

/** Add a person with a temporary password. They choose their own password on first sign-in. */
export function AddMemberForm({
  action,
  hidden,
  submitLabel,
  hint,
}: {
  action: FormAction;
  hidden?: Record<string, string>;
  submitLabel: string;
  hint: string;
}) {
  const [pw, setPw] = useState("");
  return (
    <ActionForm action={action} className="space-y-3">
      {Object.entries(hidden ?? {}).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="tm-name">Name</label>
          <input id="tm-name" name="full_name" className="input" required placeholder="Full name" />
        </div>
        <div>
          <label className="label" htmlFor="tm-email">Email</label>
          <input id="tm-email" name="email" type="email" className="input" required placeholder="name@example.com" autoComplete="off" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="tm-pw">
          Temporary password <span className="font-normal text-slate-400">(optional)</span>
        </label>
        <div className="flex gap-2">
          <input
            id="tm-pw"
            name="temp_password"
            className="input font-mono"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            minLength={8}
            autoComplete="off"
            placeholder="Leave empty to email them an invite"
          />
          <button type="button" className="btn-secondary btn-sm shrink-0" onClick={() => setPw(generate())}>
            Generate
          </button>
        </div>
        <p className="hint">{pw ? hint : "We'll email them a link to set their own password."}</p>
      </div>
      <Submit className="btn-primary w-full sm:w-auto" pendingText="Adding…">{submitLabel}</Submit>
    </ActionForm>
  );
}

/** One row with a Remove button (or a fixed label when this person can't be removed). */
export function MemberRow({
  m,
  action,
  hidden,
  canRemove,
  tag,
}: {
  m: { user_id: string; full_name: string; email: string };
  action?: FormAction;
  hidden?: Record<string, string>;
  canRemove: boolean;
  tag?: string;
}) {
  return (
    <li className="flex items-center gap-3.5 border-b border-line py-4 last:border-b-0">
      <Avatar name={m.full_name || m.email} />
      <div className="min-w-0 flex-1">
        <div className="truncate font-semibold">{m.full_name || m.email}</div>
        <div className="truncate text-[13px] text-slate-500">{m.email}</div>
      </div>
      {canRemove && action ? (
        <ActionForm action={action} confirm={`Remove ${m.full_name || m.email}? They won't be able to sign in any more.`}>
          <input type="hidden" name="user_id" value={m.user_id} />
          {Object.entries(hidden ?? {}).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
          <Submit className="btn-sm btn border border-red-200 bg-white text-red-700 hover:bg-red-50" pendingText="Removing…">Remove</Submit>
        </ActionForm>
      ) : (
        tag && <span className="whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-500">{tag}</span>
      )}
    </li>
  );
}
