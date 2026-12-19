import { Suspense } from "react";
import Link from "next/link";
import { LoginForm } from "./LoginForm";
import { Logo } from "@/components/icons";
import { BRAND_NAME } from "@/lib/brand";

export const metadata = { title: "Sign in" };

export default function LoginPage() {
  const name = BRAND_NAME;
  return (
    <div className="flex min-h-screen flex-col">
      <header className="px-6 py-5"><Link href="/"><Logo name={name} /></Link></header>
      <div className="grid flex-1 place-items-center px-5 pb-20">
        <div className="w-full max-w-[400px]">
          <h1 className="text-center text-[28px] font-semibold tracking-[-0.025em]">Welcome back</h1>
          <p className="mb-7 mt-1.5 text-center text-[15px] text-slate-500">For doctors, clinic staff and the Book My Consult team</p>
          <Suspense><LoginForm /></Suspense>
        </div>
      </div>
    </div>
  );
}
