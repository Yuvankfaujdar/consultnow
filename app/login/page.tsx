import { Suspense } from "react";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <div className="grid min-h-screen place-items-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <div className="mx-auto grid h-10 w-10 place-items-center rounded-xl bg-brand-600 text-lg font-semibold text-white">+</div>
          <h1 className="mt-3 text-xl font-semibold">Sign in</h1>
          <p className="text-sm text-slate-500">For doctors and platform admins</p>
        </div>
        <Suspense><LoginForm /></Suspense>
      </div>
    </div>
  );
}
