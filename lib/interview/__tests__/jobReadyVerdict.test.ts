import {
  JOB_READY_THRESHOLD,
  JOB_READY_WINDOW,
  MIN_ANSWERS_FOR_VERDICT,
  buildVerdictAriaLabel,
  computeJobReadyVerdict,
  formatVerdictSummary,
} from "../jobReadyVerdict";
import type { TrendPoint } from "../progress";

function trend(scores: number[], start = Date.UTC(2025, 0, 1)): TrendPoint[] {
  return scores.map((score, i) => ({
    sessionId: `s${i}`,
    role: "Dev",
    difficulty: "mid",
    score,
    completedAt: new Date(start + i * 86400000).toISOString(),
  }));
}

describe("constants", () => {
  it("are 8, 5 and 5 answers", () => {
    expect(MIN_ANSWERS_FOR_VERDICT).toBe(5);
    expect(JOB_READY_THRESHOLD).toBe(8);
    expect(JOB_READY_WINDOW).toBe(5);
  });
});

describe("computeJobReadyVerdict", () => {
  it("is ready at exactly 8.0, ready above, not ready below", () => {
    expect(computeJobReadyVerdict(trend([8, 8, 8, 8, 8])).status).toBe("ready");
    expect(computeJobReadyVerdict(trend([7, 9, 8, 8, 8])).status).toBe("ready");
    expect(computeJobReadyVerdict(trend([8, 8, 8, 8, 9])).status).toBe("ready");
    expect(computeJobReadyVerdict(trend([7, 8, 8, 8, 8])).status).toBe("not-ready");
    expect(computeJobReadyVerdict(trend([8, 8, 8, 8, 7])).displayAverage).toBe("7.8");
  });

  it("handles 7.99 / 8.00 / 8.01 boundaries with fractional scores", () => {
    const low = computeJobReadyVerdict(trend([7.99, 7.99, 7.99, 7.99, 7.99]));
    expect(low.status).toBe("not-ready");
    expect(low.displayAverage).toBe("7.9");
    expect(low.gap).toBe(0.1);

    const eq = computeJobReadyVerdict(trend([8, 8, 8, 8, 8]));
    expect(eq.status).toBe("ready");
    expect(eq.displayAverage).toBe("8.0");
    expect(eq.gap).toBe(0);

    const high = computeJobReadyVerdict(trend([8.01, 8.01, 8.01, 8.01, 8.01]));
    expect(high.status).toBe("ready");
    expect(high.displayAverage).toBe("8.0");
  });

  it("never displays a not-ready average as 8.0 and displayAverage + gap >= 8", () => {
    for (const s of [7.95, 7.99, 7.999, 7.5, 7.2]) {
      const v = computeJobReadyVerdict(trend([s, s, s, s, s]));
      expect(v.status).toBe("not-ready");
      expect(v.displayAverage).not.toBe("8.0");
      expect(Number(v.displayAverage) + (v.gap as number)).toBeGreaterThanOrEqual(8 - 1e-9);
    }
  });

  it("compares the sum so float noise at the 40 edge does not matter", () => {
    expect(computeJobReadyVerdict(trend([7.9, 8.1, 8, 8, 8])).status).toBe("ready");
    expect(computeJobReadyVerdict(trend([7.1, 8.9, 8, 8, 8])).status).toBe("ready");
    expect(computeJobReadyVerdict(trend([0.1 + 0.2 + 7.7, 8, 8, 8, 8])).status).toBe("ready");
  });

  it("reports the gap rounded up for a 7.2 average", () => {
    const v = computeJobReadyVerdict(trend([7, 7, 7, 7, 8]));
    expect(v.average).toBeCloseTo(7.2);
    expect(v.displayAverage).toBe("7.2");
    expect(v.gap).toBe(0.8);
    expect(formatVerdictSummary(v)).toBe("Average 7.2, need 8.0 (0.8 to go).");
  });

  it("is insufficient with 4 scores, even a high average, and reports needed", () => {
    const v = computeJobReadyVerdict(trend([10, 10, 10, 10]));
    expect(v.status).toBe("insufficient");
    expect(v.count).toBe(4);
    expect(v.needed).toBe(1);
    expect(v.average).toBe(10);
    expect(v.gap).toBeNull();
    expect(formatVerdictSummary(v)).toBe("Complete 5 interviews that count to get your verdict (4 of 5 done).");
  });

  it("gives a verdict at exactly 5", () => {
    const v = computeJobReadyVerdict(trend([9, 9, 9, 9, 9]));
    expect(v.status).toBe("ready");
    expect(v.needed).toBe(0);
  });

  it("handles no interviews", () => {
    const v = computeJobReadyVerdict([]);
    expect(v).toMatchObject({ status: "insufficient", count: 0, needed: 5, average: null, displayAverage: null });
    expect(formatVerdictSummary(v)).toContain("(0 of 5 done)");
  });

  it("uses only the newest 5 of 7+", () => {
    const v = computeJobReadyVerdict(trend([1, 1, 9, 9, 9, 9, 9]));
    expect(v.lastFive.map((p) => p.score)).toEqual([9, 9, 9, 9, 9]);
    expect(v.status).toBe("ready");
    expect(v.count).toBe(5);
    const w = computeJobReadyVerdict(trend([10, 10, 10, 10, 10, 1, 1, 1, 1, 1]));
    expect(w.status).toBe("not-ready");
  });

  it("sorts unsorted input by completedAt", () => {
    const t = trend([1, 2, 3, 4, 5, 6, 7]);
    const shuffled = [t[4], t[0], t[6], t[2], t[5], t[1], t[3]];
    const v = computeJobReadyVerdict(shuffled);
    expect(v.lastFive.map((p) => p.score)).toEqual([3, 4, 5, 6, 7]);
  });

  it("drops fallback 0, NaN and out-of-range scores and fills the window from valid ones", () => {
    const t = trend([9, 9, 0, 9, NaN, 11, 9, -3, 9, Infinity]);
    const v = computeJobReadyVerdict(t);
    expect(v.count).toBe(5);
    expect(v.lastFive.every((p) => p.score === 9)).toBe(true);
    expect(v.status).toBe("ready");
    expect(computeJobReadyVerdict(trend([0, 0, 9, 9, 9, 9])).status).toBe("insufficient");
  });

  it("does not mutate its input", () => {
    const t = trend([5, 6, 7]);
    const copy = [...t];
    computeJobReadyVerdict(t);
    expect(t).toEqual(copy);
  });
});

describe("buildVerdictAriaLabel", () => {
  it("lists scores oldest to newest, average, threshold and verdict", () => {
    const label = buildVerdictAriaLabel(computeJobReadyVerdict(trend([7, 8, 9, 8, 7])));
    expect(label).toBe(
      "Last 5 interview scores, oldest to newest: 7, 8, 9, 8, 7. Average 7.8. Needed 8 to be job ready. Verdict: not job ready yet."
    );
    expect(buildVerdictAriaLabel(computeJobReadyVerdict(trend([8, 8, 8, 8, 8])))).toContain("Verdict: job ready.");
  });

  it("reports progress when insufficient", () => {
    expect(buildVerdictAriaLabel(computeJobReadyVerdict(trend([7, 9])))).toBe(
      "Interview scores so far: 7, 9. Complete 5 interviews that count to get your verdict (2 of 5 done)."
    );
    expect(buildVerdictAriaLabel(computeJobReadyVerdict([]))).toBe(
      "No interviews that count yet. Complete 5 interviews that count to get your verdict (0 of 5 done)."
    );
  });
});

describe("formatVerdictSummary", () => {
  it("ready line", () => {
    expect(formatVerdictSummary(computeJobReadyVerdict(trend([8, 8, 9, 8, 9])))).toBe(
      "Average 8.4 across your last 5 interviews."
    );
  });
});

it("interviews that do not count do not add to the number done", () => {
  const points = trend([9, 9, 9]).map((p, i) => (i === 0 ? { ...p, excludedFromVerdict: true as const } : p));
  expect(formatVerdictSummary(computeJobReadyVerdict(points))).toBe(
    "Complete 5 interviews that count to get your verdict (2 of 5 done)."
  );
});
