"use client";

import { useMemo, useState } from "react";
import {
  clearFeatureFlagOverride,
  setFeatureFlagOverride,
  type FeatureFlagRow,
} from "@/app/feature-flags-actions";
import {
  applyFlagChange,
  changedCount,
  describeDependencies,
  filterFlags,
  flagLabel,
  groupFlags,
  groupLabel,
  resetFlagRow,
} from "@/lib/admin/flags";
import Switch from "./Switch";
import { BTN_OUTLINE, INPUT, SEGMENT_GROUP, segmentClass } from "./ui";

export default function FlagsClient({ flags }: { flags: FeatureFlagRow[] }) {
  const [rows, setRows] = useState<FeatureFlagRow[]>(flags);
  const [query, setQuery] = useState("");
  const [changedOnly, setChangedOnly] = useState(false);
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);

  const changed = changedCount(rows);
  const visible = useMemo(() => filterFlags(rows, { query, changedOnly }), [rows, query, changedOnly]);
  const groups = useMemo(() => groupFlags(visible), [visible]);

  const run = async (
    row: FeatureFlagRow,
    optimistic: (r: FeatureFlagRow[]) => FeatureFlagRow[],
    call: () => Promise<{ success: true } | { success: false; error: string }>,
    done: string,
    failed: string
  ) => {
    setError(null);
    setMessage("");
    setPending((p) => ({ ...p, [row.path]: true }));
    setRows(optimistic);
    try {
      const res = await call();
      if (res.success) {
        setMessage(done);
      } else {
        throw new Error(res.error);
      }
    } catch {
      // Roll this row back to what it was before the click.
      setRows((r) => r.map((x) => (x.path === row.path ? row : x)));
      setError(failed);
    } finally {
      setPending((p) => {
        const next = { ...p };
        delete next[row.path];
        return next;
      });
    }
  };

  const toggle = (row: FeatureFlagRow, value: boolean) =>
    run(
      row,
      (r) => applyFlagChange(r, row.path, value),
      () => setFeatureFlagOverride(row.path, value),
      `${flagLabel(row)} turned ${value ? "on" : "off"}.`,
      `Couldn't update ${flagLabel(row)}. It was put back.`
    );

  const reset = (row: FeatureFlagRow) =>
    run(
      row,
      (r) => resetFlagRow(r, row.path),
      () => clearFeatureFlagOverride(row.path),
      `${flagLabel(row)} reset to its default (${row.envDefault ? "on" : "off"}).`,
      `Couldn't reset ${flagLabel(row)}. It was put back.`
    );

  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <div>
        <h1 tabIndex={-1} className="text-2xl font-extrabold outline-none">
          Feature flags
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
          Each switch starts from its deployment default. Changing it here saves an override for everyone; Reset goes
          back to the default. Other server instances can take up to 30 seconds to reflect a change.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="max-w-sm flex-1 basis-64">
          <label htmlFor="flag-search" className="sr-only">
            Search flags
          </label>
          <input
            id="flag-search"
            type="search"
            value={query}
            placeholder="Search flags"
            onChange={(e) => setQuery(e.target.value)}
            className={INPUT}
          />
        </div>
        <div role="group" aria-label="Show" className={SEGMENT_GROUP}>
          <button type="button" aria-pressed={!changedOnly} onClick={() => setChangedOnly(false)} className={segmentClass(!changedOnly)}>
            All
          </button>
          <button type="button" aria-pressed={changedOnly} onClick={() => setChangedOnly(true)} className={segmentClass(changedOnly)}>
            {`Changed only (${changed})`}
          </button>
        </div>
      </div>

      <p role="status" aria-live="polite" className="min-h-5 text-sm text-emerald-300">
        {message}
      </p>
      {error ? (
        <p role="alert" className="rounded-lg border border-red-400 bg-red-950 px-3 py-2 text-sm text-red-300">
          {error}
        </p>
      ) : null}

      {groups.length === 0 ? (
        <p className="rounded-xl border border-slate-800 p-6 text-sm">No flags match.</p>
      ) : (
        groups.map((g) => (
          <section key={g.category} aria-labelledby={`flag-group-${g.category}`} className="overflow-hidden rounded-xl border border-slate-800">
            <h2
              id={`flag-group-${g.category}`}
              className="bg-slate-900 px-4 py-3 text-xs font-bold uppercase tracking-wider text-slate-300"
            >
              {g.label}
            </h2>
            <ul>
              {g.rows.map((row) => {
                const deps = describeDependencies(row.path, rows);
                const busy = pending[row.path] === true;
                const overridden = row.override !== null;
                return (
                  <li key={row.path} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-800 px-4 py-3">
                    <div className="min-w-0 flex-1 basis-60">
                      <p className="text-[15px] font-semibold">{flagLabel(row)}</p>
                      <p className="mt-0.5 text-sm text-slate-300">
                        <code>{row.path}</code> · default {row.envDefault ? "On" : "Off"}
                      </p>
                      {deps.map((d) => (
                        <p key={d} className="mt-0.5 text-sm text-slate-300">
                          {d}
                        </p>
                      ))}
                    </div>
                    {overridden ? (
                      <span className="rounded-md bg-amber-950 px-2 py-0.5 text-xs font-semibold text-amber-200">Override</span>
                    ) : null}
                    {overridden ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => reset(row)}
                        aria-label={`Reset ${flagLabel(row)} to default`}
                        className={BTN_OUTLINE}
                      >
                        Reset
                      </button>
                    ) : null}
                    <Switch
                      checked={row.effective}
                      disabled={busy}
                      label={`${groupLabel(row.category)}: ${flagLabel(row)}`}
                      onChange={(v) => toggle(row, v)}
                    />
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}

      <p className="text-sm text-slate-300">
        {`${changed} changed of ${rows.length} flags. Changes apply to everyone right away.`}
      </p>
    </div>
  );
}
