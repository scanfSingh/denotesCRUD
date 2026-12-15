// Server-only: uses node:crypto. Never import from a client component.
import { createHmac, randomUUID } from "node:crypto";

export const TOKEN_ISSUER = "denotes-web";
export const TOKEN_AUDIENCE = "denotes-java-api";
export const TOKEN_TTL_SECONDS = 60;

const b64url = (v: string | Buffer) => Buffer.from(v).toString("base64url");

/** HS256 service token for the Java API. `secret` is JAVA_API_SECRET, never AUTH_SECRET. */
export function signServiceToken(userId: string, secret: string, nowMs: number = Date.now()): string {
  const iat = Math.floor(nowMs / 1000);
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(
    JSON.stringify({
      iss: TOKEN_ISSUER,
      aud: TOKEN_AUDIENCE,
      sub: userId,
      iat,
      exp: iat + TOKEN_TTL_SECONDS,
      jti: randomUUID(),
    })
  );
  const sig = createHmac("sha256", secret).update(`${header}.${payload}`).digest();
  return `${header}.${payload}.${b64url(sig)}`;
}
