"use client";

import { useState } from "react";
import { ActionForm, Submit } from "@/components/ActionForm";
import { saveConsultationType, deleteConsultationType } from "@/app/actions";
import type { ConsultationType } from "@/lib/pricing";

const rupees = (p: number | null) => (p == null ? "" : String(p / 100));

export function TypeForm({ doctorId, type }: { doctorId: string; type?: ConsultationType }) {
  const [mode, setMode] = useState<"slot" | "per_minute">(type?.pricing_mode ?? "slot");
  return (
    <div className="space-y-3">
      <ActionForm action={saveConsultationType} className="space-y-4">
        <input type="hidden" name="doctor_id" value={doctorId} />
        {type && <input type="hidden" name="id" value={type.id} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Name</label>
            <input name="name" className="input" defaultValue={type?.name} placeholder="General consultation" required />
          </div>
          <div>
            <label className="label">How is it priced?</label>
            <select name="pricing_mode" className="input" value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
              <option value="slot">Fixed price per slot</option>
              <option value="per_minute">Price per minute (patient picks duration)</option>
            </select>
          </div>
        </div>

        {mode === "slot" ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label">Slot length (minutes)</label>
              <input name="duration_minutes" type="number" min={1} max={240} className="input" defaultValue={type?.duration_minutes ?? 15} />
            </div>
            <div>
              <label className="label">Price (₹)</label>
              <input name="price" inputMode="decimal" className="input" defaultValue={rupees(type?.price_paise ?? null)} placeholder="500" required />
            </div>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-4">
            <div>
              <label className="label">Price per minute (₹)</label>
              <input name="per_minute_price" inputMode="decimal" className="input" defaultValue={rupees(type?.per_minute_paise ?? null)} placeholder="30" required />
            </div>
            <div>
              <label className="label">Minimum minutes</label>
              <input name="min_minutes" type="number" min={1} max={240} className="input" defaultValue={type?.min_minutes ?? 1} />
            </div>
            <div>
              <label className="label">Maximum minutes</label>
              <input name="max_minutes" type="number" min={1} max={240} className="input" defaultValue={type?.max_minutes ?? 30} />
            </div>
            <div>
              <label className="label">Step (minutes)</label>
              <input name="minute_step" type="number" min={1} className="input" defaultValue={type?.minute_step ?? 5} />
              <p className="hint">e.g. 5 → 10, 15, 20 min</p>
            </div>
          </div>
        )}

        <div>
          <label className="label">Description (shown to patients)</label>
          <input name="description" className="input" defaultValue={type?.description} placeholder="For new symptoms, follow-ups and report reviews" />
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="is_active" defaultChecked={type?.is_active ?? true} /> Bookable
          </label>
          <label className="flex items-center gap-2 text-sm">
            Order <input name="sort_order" type="number" className="input w-20" defaultValue={type?.sort_order ?? 0} />
          </label>
          <Submit>{type ? "Save changes" : "Add consultation type"}</Submit>
        </div>
      </ActionForm>
      {type && (
        <ActionForm action={deleteConsultationType} confirm="Delete this consultation type?">
          <input type="hidden" name="doctor_id" value={doctorId} />
          <input type="hidden" name="id" value={type.id} />
          <Submit className="btn-danger btn-sm" pendingText="Deleting…">Delete</Submit>
        </ActionForm>
      )}
    </div>
  );
}
