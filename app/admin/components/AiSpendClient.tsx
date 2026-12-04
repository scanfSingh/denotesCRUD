"use client";

import { useEffect, useRef, useState } from "react";
import { resetAiBudgetCap, setAiBudgetCap } from "@/app/ai-spend-actions";
import type { CapSource, ProviderSpendSummary } from "@/types/aiSpend";
import ConfirmDialog from "./ConfirmDialog";
import { BTN_OUTLINE, BTN_PRIMARY, FOCUS, INPUT } from "./ui";

const LINK = `text-indigo-300 underline hover:text-indigo-100 ${FOCUS}`;

const usd = (n: number) => `$${n.toFixed(2)}`;

const SOURCE_LABEL: Record<CapSource, string> = {
  override: "Admin override",
  env: "Env default",
  default: "Env default",
};

export default function AiSpendClient({ month, providers }: { month: string; providers: ProviderSpendSummary[] }) {
  // The actions call revalidatePath, so the page re-renders with fresh props.
  const rows = providers;
  const [inputs, setInputs] = useState<Record<string, string>>(() =>
    Object.fromEntries(providers.map((p) => [p.provider, String(p.cap)]))
  );
  useEffect(() => {
    setInputs(Object.fromEntries(providers.map((p) => [p.provider, String(p.cap)])));
  }, [providers]);
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [resetting, setResetting] = useState<ProviderSpendSummary | null>(null);
  const resetOpenerRef = useRef<HTMLButtonElement | null>(null);

  const setBusy = (provider: string, value: boolean) =>
    setPending((p) => {
      const next = { ...p };
      if (value) next[provider] = true;
      else delete next[provider];
      return next;
    });

  const save = async (row: ProviderSpendSummary) => {
    setError(null);
    setMessage("");
    const raw = (inputs[row.provider] ?? "").trim();
    const value = raw === "" ? Number.NaN : Number(raw);
    if (!Number.isFinite(value) || value < 0 || value > 10000) {
      setError(`${row.label}: enter a number from 0 to 10000.`);
      return;
    }
    setBusy(row.provider, true);
    try {
      const res = await setAiBudgetCap(row.provider, value);
      if (!res.success) {
        setError(`${row.label}: ${res.error}`);
        return;
      }
      setMessage(`${row.label} cap saved: ${usd(value)} per month.`);
    } catch {
      setError(`Couldn't save the ${row.label} cap.`);
    } finally {
      setBusy(row.provider, false);
    }
  };

  const doReset = async () => {
    const row = resetting;
    if (!row) return;
    setError(null);
    setMessage("");
    setBusy(row.provider, true);
    try {
      const res = await resetAiBudgetCap(row.provider);
      if (!res.success) {
        setError(`${row.label}: ${res.error}`);
        return;
      }
      setMessage(`${row.label} cap reset to its default.`);
    } catch {
      setError(`Couldn't reset the ${row.label} cap.`);
    } finally {
      setBusy(row.provider, false);
      setResetting(null);
    }
  };

  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <div>
        <h1 tabIndex={-1} className="text-2xl font-extrabold outline-none">
          AI spend
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
          {`Estimated spend for ${month} (UTC) against each provider's monthly cap. At the cap, that provider is switched off until next month.`}
        </p>
      </div>

      <p role="status" aria-live="polite" className="min-h-5 text-sm text-emerald-300">
        {message}
      </p>
      {error ? (
        <p role="alert" className="rounded-lg border border-red-400 bg-red-950 px-3 py-2 text-sm text-red-300">
          {error}
        </p>
      ) : null}

      {rows.map((row) => {
        const over = row.cap <= 0 || row.monthSpendUsd >= row.cap;
        const pct = row.cap > 0 ? Math.min(100, (row.monthSpendUsd / row.cap) * 100) : 100;
        const busy = pending[row.provider] === true;
        const inputId = `cap-${row.provider}`;
        return (
          <section
            key={row.provider}
            aria-labelledby={`spend-${row.provider}`}
            className="rounded-xl border border-slate-800 bg-slate-900 p-4"
          >
            <div className="flex flex-wrap items-center gap-3">
              <h2 id={`spend-${row.provider}`} className="flex-1 text-base font-bold">
                {row.label}
              </h2>
              <span
                className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                  row.capSource === "override" ? "bg-amber-950 text-amber-200" : "bg-slate-800 text-slate-200"
                }`}
              >
                {SOURCE_LABEL[row.capSource]}
              </span>
            </div>

            <div
              role="meter"
              aria-label={`${row.label} spend this month`}
              aria-valuemin={0}
              aria-valuemax={row.cap}
              aria-valuenow={Math.min(row.monthSpendUsd, row.cap)}
              aria-valuetext={`${usd(row.monthSpendUsd)} of ${usd(row.cap)}`}
              className="mt-3 h-3 w-full overflow-hidden rounded-md bg-slate-800"
            >
              <div className={`h-full ${over ? "bg-red-700" : "bg-indigo-700"}`} style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-2 text-sm text-slate-200">{`${usd(row.monthSpendUsd)} of ${usd(row.cap)} this month`}</p>
            <p className="mt-0.5 text-sm text-slate-300">
              {`${row.requests} requests this month · Last month ${usd(row.lastMonthUsd)}`}
            </p>

            <div className="mt-3 flex flex-wrap items-end gap-3">
              <div className="w-40">
                <label htmlFor={inputId} className="mb-1 block text-sm font-medium">
                  {`${row.label} monthly cap (USD)`}
                </label>
                <input
                  id={inputId}
                  type="number"
                  min={0}
                  max={10000}
                  step="any"
                  inputMode="decimal"
                  value={inputs[row.provider] ?? ""}
                  onChange={(e) => setInputs((i) => ({ ...i, [row.provider]: e.target.value }))}
                  className={INPUT}
                />
              </div>
              <button type="button" disabled={busy} onClick={() => void save(row)} className={BTN_PRIMARY}>
                {`Save ${row.label} cap`}
              </button>
              {row.capSource === "override" ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={(e) => {
                    resetOpenerRef.current = e.currentTarget;
                    setResetting(row);
                  }}
                  className={BTN_OUTLINE}
                >
                  {`Reset ${row.label} to default`}
                </button>
              ) : null}
            </div>
            <p className="mt-2 text-sm text-slate-300">0 turns this provider off.</p>
          </section>
        );
      })}

      <div className="text-sm text-slate-300">
        <p>Figures are estimates from token usage. The provider dashboard is authoritative.</p>
        <ul className="mt-1.5 flex flex-col gap-1">
          {rows.map((row) => (
            <li key={row.provider}>
              <a href={`https://${row.billingUrl}`} target="_blank" rel="noopener noreferrer" className={LINK}>
                {row.billingUrl}
              </a>
            </li>
          ))}
        </ul>
      </div>

      <ConfirmDialog
        open={resetting !== null}
        title={resetting ? `Reset ${resetting.label} cap?` : "Reset cap?"}
        description="This removes the admin override. The cap goes back to the deployment default."
        confirmLabel="Reset cap"
        pending={resetting ? pending[resetting.provider] === true : false}
        onConfirm={() => void doReset()}
        onCancel={() => setResetting(null)}
        returnFocusRef={resetOpenerRef}
      />
    </div>
  );
}
