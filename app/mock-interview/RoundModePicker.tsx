"use client";

import {
  MODES,
  MODE_IDS,
  ROUNDS,
  ROUND_IDS,
  type InterviewMode,
  type InterviewRound,
} from "@/lib/interview/rounds";

interface Props {
  round: InterviewRound;
  mode: InterviewMode;
  onRoundChange: (round: InterviewRound) => void;
  onModeChange: (mode: InterviewMode) => void;
}

const cardClass =
  "flex min-h-11 cursor-pointer flex-col justify-center rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-sm text-slate-400 transition-colors hover:bg-white/[0.06] has-[:checked]:border-purple-500 has-[:checked]:bg-purple-600 has-[:checked]:text-white has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-purple-400";

/** Two fieldset/legend radio-card groups: which round, and practice vs real. Native radios keep arrow-key navigation. */
export default function RoundModePicker({ round, mode, onRoundChange, onModeChange }: Props) {
  return (
    <>
      <fieldset>
        <legend className="block text-sm font-medium text-white mb-1.5">Which round?</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {ROUND_IDS.map((id) => (
            <label key={id} className={cardClass}>
              <input
                type="radio"
                name="interview-round"
                value={id}
                checked={round === id}
                onChange={() => onRoundChange(id)}
                className="sr-only"
              />
              <span className="font-medium">{id === "hr" ? ROUNDS[id].label : `${ROUNDS[id].label} round`}</span>
              <span className="text-[11px] font-normal opacity-80">{ROUNDS[id].description}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="block text-sm font-medium text-white mb-1.5">How do you want to practise?</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {MODE_IDS.map((id) => (
            <label key={id} className={cardClass}>
              <input
                type="radio"
                name="interview-mode"
                value={id}
                checked={mode === id}
                onChange={() => onModeChange(id)}
                className="sr-only"
              />
              <span className="font-medium">{MODES[id].label}</span>
              <span className="text-[11px] font-normal opacity-80">{MODES[id].description}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}
