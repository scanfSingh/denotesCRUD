export type AiFeature = "interview" | "cv" | "rag" | "audio";

export const AI_LIMIT_ERROR_CODE = "AI_LIMIT_REACHED" as const;

export interface AiLimitInfo {
  /** True for admins: no counter is kept. */
  exempt?: boolean;
  limit?: number;
  used?: number;
  remaining?: number;
}
