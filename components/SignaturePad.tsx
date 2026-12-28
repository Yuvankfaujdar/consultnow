"use client";

import { useRef, useState } from "react";

const W = 300;
const H = 100;

/** Draws a signature with a finger, pen or mouse and gives it back as an SVG path. */
export function SignaturePad({ value, onChange }: { value: string; onChange: (path: string) => void }) {
  const svg = useRef<SVGSVGElement>(null);
  const last = useRef<[number, number] | null>(null);
  const [live, setLive] = useState(value);

  function point(e: React.PointerEvent): [number, number] {
    const r = svg.current!.getBoundingClientRect();
    const at = (v: number, max: number) => Math.round(Math.min(max, Math.max(0, v)) * 10) / 10;
    return [at(((e.clientX - r.left) / r.width) * W, W), at(((e.clientY - r.top) / r.height) * H, H)];
  }

  return (
    <div>
      <svg
        ref={svg}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={live ? "Your signature" : "Empty signature box. Draw your signature here."}
        className="block w-full max-w-[420px] cursor-crosshair touch-none rounded-xl border-[1.5px] border-dashed border-slate-400 bg-white"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          const p = point(e);
          last.current = p;
          setLive((d) => `${d}M${p[0]} ${p[1]}`);
        }}
        onPointerMove={(e) => {
          if (!last.current) return;
          const p = point(e);
          if (Math.hypot(p[0] - last.current[0], p[1] - last.current[1]) < 1.2) return;
          last.current = p;
          setLive((d) => `${d}L${p[0]} ${p[1]}`);
        }}
        onPointerUp={() => { last.current = null; onChange(live); }}
        onPointerCancel={() => { last.current = null; onChange(live); }}
      >
        <path d={live} fill="none" stroke="#1E3A8A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <button type="button" className="mt-1 min-h-[44px] text-[13px] font-semibold text-brand-600" onClick={() => { setLive(""); onChange(""); }}>Clear and draw again</button>
    </div>
  );
}
