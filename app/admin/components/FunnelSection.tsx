import type { FunnelView } from "@/lib/analytics/funnel";

const CARD = "rounded-xl border border-slate-800 bg-slate-900 p-4";

const pct = (n: number | null) => (n === null ? "n/a" : `${n}%`);

/** Growth funnel for the admin overview (server component, mono-safe). */
export default function FunnelSection({ funnel }: { funnel: FunnelView }) {
  return (
    <section aria-labelledby="ov-funnel" className={`${CARD} lg:col-span-2`}>
      <h2 id="ov-funnel" className="text-base font-bold">
        Growth funnel
      </h2>
      {!funnel.enabled ? (
        <p className="mt-2 text-sm text-slate-300">Analytics is off</p>
      ) : funnel.failed ? (
        <p className="mt-2 rounded-lg border border-red-400 bg-red-950 px-3 py-2 text-sm text-red-300">
          Couldn&apos;t load the growth funnel. Reload the page to try again.
        </p>
      ) : (
        <>
          <p className="mt-2 text-xs text-slate-300">
            Each step counts users whose first event happened in the period. Percentages are capped at 100 because
            existing users can reach a step in a later period than they signed up.
          </p>
          <div className="mt-3 grid gap-4 lg:grid-cols-2">
            {funnel.windows.map((w) => (
              <div key={w.days} className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <caption className="pb-2 text-left text-sm font-semibold">{`Last ${w.days} days`}</caption>
                  <thead>
                    <tr className="text-xs text-slate-300">
                      <th scope="col" className="py-1 pr-3 font-medium">
                        Step
                      </th>
                      <th scope="col" className="py-1 pr-3 text-right font-medium">
                        Users
                      </th>
                      <th scope="col" className="py-1 pr-3 text-right font-medium">
                        From previous
                      </th>
                      <th scope="col" className="py-1 text-right font-medium">
                        From sign-up
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {w.steps.map((s) => (
                      <tr key={s.key}>
                        <th scope="row" className="py-2 pr-3 font-medium">
                          {s.label}
                        </th>
                        <td className="py-2 pr-3 text-right tabular-nums">{s.count}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{pct(s.fromPrevious)}</td>
                        <td className="py-2 text-right tabular-nums">{pct(s.fromSignup)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
