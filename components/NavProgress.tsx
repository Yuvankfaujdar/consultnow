"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

const START_EVENT = "navprogress:start";

/** Call before a programmatic navigation (router.push / replace) to show the bar. */
export function startNavProgress() {
  window.dispatchEvent(new Event(START_EVENT));
}

/**
 * Thin bar at the top of the window that appears the moment a link is clicked
 * and finishes when the new page has loaded, so a slow page never looks like
 * a click that did nothing.
 */
export function NavProgress() {
  const pathname = usePathname();
  const search = useSearchParams();
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");
  const [width, setWidth] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const start = () => {
      if (timer.current) clearInterval(timer.current);
      setState("loading");
      setWidth(8);
      // Creep towards 90% while waiting; never reach 100% until the page arrives.
      timer.current = setInterval(() => setWidth((w) => (w < 90 ? w + (90 - w) * 0.08 : w)), 200);
    };

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const href = a.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return;
      start();
    };

    // Plain HTML forms (e.g. Sign out) navigate too.
    const onSubmit = (e: SubmitEvent) => {
      const f = e.target as HTMLFormElement;
      if (!e.defaultPrevented && typeof f.getAttribute("action") === "string" && f.getAttribute("action")?.startsWith("/")) start();
    };

    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit);
    window.addEventListener(START_EVENT, start);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit);
      window.removeEventListener(START_EVENT, start);
    };
  }, []);

  // New page arrived: finish the bar, then hide it.
  useEffect(() => {
    if (timer.current) clearInterval(timer.current);
    setWidth(100);
    setState((s) => (s === "loading" ? "done" : s));
    const t = setTimeout(() => {
      setState("idle");
      setWidth(0);
    }, 300);
    return () => clearTimeout(t);
  }, [pathname, search]);

  if (state === "idle") return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px]" role="progressbar" aria-label="Loading page">
      <div
        className="h-full bg-brand-600 shadow-[0_0_8px_rgba(14,138,107,0.6)] transition-[width,opacity] duration-200 ease-out"
        style={{ width: `${width}%`, opacity: state === "done" ? 0 : 1 }}
      />
    </div>
  );
}
