"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Re-checks the booking every few seconds while payment is being confirmed. */
export function Refresher() {
  const router = useRouter();
  useEffect(() => {
    let n = 0;
    const t = setInterval(() => {
      if (++n > 40) return clearInterval(t);
      router.refresh();
    }, 3000);
    return () => clearInterval(t);
  }, [router]);
  return null;
}
