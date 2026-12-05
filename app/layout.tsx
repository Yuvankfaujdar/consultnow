import type { Metadata } from "next";
import "./globals.css";

const name = process.env.NEXT_PUBLIC_PLATFORM_NAME ?? "DocConsult";

export const metadata: Metadata = {
  title: { default: name, template: `%s · ${name}` },
  description: "Book an online consultation with your doctor.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
