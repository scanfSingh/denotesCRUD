import type { ReactNode } from "react";
import PrintButton from "@/app/components/PrintButton";

export const formatReportDate = (value: unknown) => {
  const d = new Date(value as string);
  return value && !Number.isNaN(d.getTime())
    ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
    : "";
};

export function ReportSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="mb-2 text-base font-semibold break-after-avoid">{title}</h2>
      {children}
    </section>
  );
}

export function BulletList({ items }: { items: string[] }) {
  return (
    <ul className="list-disc space-y-1 pl-5">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

export default function ReportShell({ title, meta, children }: { title: string; meta: string; children: ReactNode }) {
  return (
    <article className="mx-auto w-full max-w-3xl px-6 py-8 text-sm leading-relaxed break-words print:max-w-none print:p-0">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold">{title}</h1>
          <p className="mt-1 text-gray-600">{meta}</p>
        </div>
        <PrintButton />
      </header>
      {children}
    </article>
  );
}
