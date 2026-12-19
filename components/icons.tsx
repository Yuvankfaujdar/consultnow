import { BRAND_NAME } from "@/lib/brand";

/** Stroke icons from the redesign. */
type P = { className?: string; size?: number };
const base = (size = 18) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.9,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
});

export const Icon = {
  home: ({ className, size }: P) => (
    <svg {...base(size)} className={className}><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" /></svg>
  ),
  calendar: ({ className, size }: P) => (
    <svg {...base(size)} className={className}><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
  ),
  clock: ({ className, size }: P) => (
    <svg {...base(size)} className={className}><path d="M12 8v4l3 2" /><circle cx="12" cy="12" r="9" /></svg>
  ),
  wallet: ({ className, size }: P) => (
    <svg {...base(size)} className={className}><rect x="2" y="6" width="20" height="13" rx="3" /><path d="M2 10h20M6 15h4" /></svg>
  ),
  people: ({ className, size }: P) => (
    <svg {...base(size)} className={className}>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c1-3.5 3.5-5.5 6.5-5.5s5.5 2 6.5 5.5" />
      <path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c1.8.7 3 2.5 3.5 5.2" />
    </svg>
  ),
  person: ({ className, size }: P) => (
    <svg {...base(size)} className={className}><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg>
  ),
  settings: ({ className, size }: P) => (
    <svg {...base(size)} className={className}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </svg>
  ),
  video: ({ className, size }: P) => (
    <svg {...base(size)} className={className}><rect x="2" y="6" width="14" height="12" rx="2" /><path d="M16 10l6-3v10l-6-3" /></svg>
  ),
  mail: ({ className, size }: P) => (
    <svg {...base(size)} className={className}><path d="M4 6h16v12H4z" /><path d="M4 7l8 6 8-6" /></svg>
  ),
  shield: ({ className, size }: P) => (
    <svg {...base(size)} className={className}><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z" /><path d="M9 12l2 2 4-4" /></svg>
  ),
  check: ({ className, size }: P) => (
    <svg {...base(size)} strokeWidth={2.4} className={className}><path d="M5 12l5 5L20 7" /></svg>
  ),
  cross: ({ className, size }: P) => (
    <svg {...base(size)} strokeWidth={2.4} className={className}><path d="M6 6l12 12M18 6L6 18" /></svg>
  ),
  chevron: ({ className, size }: P) => (
    <svg {...base(size)} strokeWidth={2} className={className}><path d="M9 6l6 6-6 6" /></svg>
  ),
  plus: ({ className, size }: P) => (
    <svg {...base(size)} strokeWidth={3} className={className}><path d="M12 5v14M5 12h14" /></svg>
  ),
};
export type IconName = keyof typeof Icon;

export function Logo({ name = BRAND_NAME }: { name?: string }) {
  return (
    <span className="flex items-center gap-2 font-semibold tracking-tight text-ink">
      <svg viewBox="0 0 64 64" width={26} height={26} aria-hidden="true" className="shrink-0">
        <rect width="64" height="64" rx="14" className="fill-brand-600" />
        <path d="M14 18a6 6 0 0 1 6-6h24a6 6 0 0 1 6 6v18a6 6 0 0 1-6 6H29l-9 8v-8a6 6 0 0 1-6-6z" fill="#fff" />
        <path d="M32 18v18M23 27h18" strokeWidth={5.5} strokeLinecap="round" className="stroke-brand-600" />
      </svg>
      {name}
    </span>
  );
}
