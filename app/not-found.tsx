import Link from "next/link";

export default function NotFound() {
  return (
    <div className="grid min-h-screen place-items-center px-4 text-center">
      <div>
        <h1 className="text-2xl font-semibold">Page not found</h1>
        <p className="mt-2 text-slate-500">Check the link, or ask your doctor for their booking page.</p>
        <Link href="/" className="btn-secondary mt-6">Home</Link>
      </div>
    </div>
  );
}
