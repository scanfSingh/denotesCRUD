/** Longest chat message, in characters after trimming. Checked by the page and by the API. */
export const MAX_CHAT_MESSAGE_CHARS = 2_000;
export const MAX_CHAT_SESSION_ID_CHARS = 100;

export function isChatSessionId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= MAX_CHAT_SESSION_ID_CHARS;
}
