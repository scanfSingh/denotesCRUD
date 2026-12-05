import Link from "next/link";

export default function ReportCardNotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-950 px-4 text-center text-slate-100">
      <h1 className="text-xl font-semibold">This report is no longer shared</h1>
      <p className="text-sm text-slate-300">The owner may have stopped sharing it, or the link is wrong.</p>
      <Link href="/" className="text-sm font-medium text-sky-300 underline hover:text-sky-200">
        Try denotes free
      </Link>
    </main>
  );
}
