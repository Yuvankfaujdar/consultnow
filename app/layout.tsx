import type { Metadata } from "next";
import { Suspense } from "react";
import "@fontsource-variable/inter";
import "./globals.css";
import { NavProgress } from "@/components/NavProgress";

const name = process.env.NEXT_PUBLIC_PLATFORM_NAME ?? "ConsultNow";

export const metadata: Metadata = {
  title: { default: name, template: `%s · ${name}` },
  description: "Book an online consultation with your doctor.",
};

export const viewport = { themeColor: "#F6F5F3" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">
        <Suspense>
          <NavProgress />
        </Suspense>
        {children}
      </body>
    </html>
  );
}
