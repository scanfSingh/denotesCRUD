/** Vercel serverless request bodies are capped at 4.5 MB; leave room for multipart overhead. */
export const MAX_AUDIO_BYTES = 4 * 1024 * 1024;
/** Maximum recording length (seconds), enforced from the client-declared duration. */
export const MAX_AUDIO_SECONDS = 300;
