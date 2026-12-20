"use client";

import { useEffect, useRef, useState } from "react";
import { suggestSlug } from "@/app/actions";
import { shortSlugCandidates } from "@/lib/slug";

/**
 * Booking link field. On a new doctor it fills itself from the Full name field with the
 * shortest free link (sahitya, sahitya-s, …) until the admin types their own.
 */
export function SlugInput({ current, siteHost }: { current?: string; siteHost: string }) {
  const [value, setValue] = useState(current ?? "");
  const [auto, setAuto] = useState(!current);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!auto) return;
    const nameInput = ref.current?.form?.elements.namedItem("full_name") as HTMLInputElement | null;
    if (!nameInput) return;
    let timer: ReturnType<typeof setTimeout>;
    let seq = 0;
    const onName = () => {
      const name = nameInput.value;
      setValue(shortSlugCandidates(name)[0] ?? "");
      clearTimeout(timer);
      const mine = ++seq;
      timer = setTimeout(async () => {
        const free = await suggestSlug(name).catch(() => "");
        if (free && mine === seq) setValue(free);
      }, 400);
    };
    nameInput.addEventListener("input", onName);
    if (nameInput.value) onName();
    return () => {
      nameInput.removeEventListener("input", onName);
      clearTimeout(timer);
    };
  }, [auto]);

  return (
    <div>
      <div className="flex items-center rounded-xl">
        <span className="mr-2 whitespace-nowrap text-sm text-slate-500">{siteHost}/d/</span>
        <input
          ref={ref}
          name="slug"
          className="input"
          value={value}
          onChange={(e) => {
            setAuto(false);
            setValue(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"));
          }}
          placeholder="sahitya"
        />
      </div>
      <input type="hidden" name="slug_auto" value={auto && !current ? "1" : ""} />
    </div>
  );
}
