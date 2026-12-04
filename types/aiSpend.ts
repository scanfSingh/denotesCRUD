export type AiProvider = "openai" | "gemini" | "groq";

export const AI_PROVIDERS: readonly AiProvider[] = ["openai", "gemini", "groq"];

export type UsageMethod = "reported" | "estimated-text" | "duration" | "estimated-bytes";

export const AI_BUDGET_ERROR_CODE = "AI_BUDGET_REACHED" as const;

export type CapSource = "override" | "env" | "default";

/** One doc per provider per UTC month. Money is integer micro-USD. */
export interface AiSpendDoc {
  provider: AiProvider;
  /** UTC month, YYYY-MM. */
  month: string;
  costMicroUsd: number;
  requests: number;
  inputTokens: number;
  outputTokens: number;
  audioSeconds: number;
  methods: Partial<Record<UsageMethod, number>>;
  updatedAt: Date;
}

export interface ProviderSpendSummary {
  provider: AiProvider;
  label: string;
  monthSpendUsd: number;
  cap: number;
  capSource: CapSource;
  requests: number;
  lastMonthUsd: number;
  billingUrl: string;
}
