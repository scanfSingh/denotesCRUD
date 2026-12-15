/** @jest-environment node */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..", "..");
const src = readFileSync(join(root, "render.yaml"), "utf8");
const lines = src.split("\n");

// Flat, fixed-layout reader: top-level service scalars (4-space indent after "- type").
const scalar = (key: string): string | undefined => {
  const m = src.match(new RegExp(`^(?:  - |    )${key}: (.+)$`, "m"));
  return m?.[1].trim();
};

interface Env { key: string; value?: string; sync?: string }
const envVars: Env[] = [];
let inEnv = false;
for (const line of lines) {
  if (/^    envVars:/.test(line)) { inEnv = true; continue; }
  if (!inEnv) continue;
  const k = line.match(/^      - key: (.+)$/);
  if (k) { envVars.push({ key: k[1].trim() }); continue; }
  const v = line.match(/^        (value|sync): (.+)$/);
  if (v && envVars.length) envVars[envVars.length - 1][v[1] as "value" | "sync"] = v[2].trim();
}
const env = (k: string) => envVars.find((e) => e.key === k);

describe("render.yaml Blueprint", () => {
  it("defines exactly one docker web service with valid paths", () => {
    expect(lines.filter((l) => /^\s*- type:/.test(l))).toHaveLength(1);
    expect(scalar("type")).toBe("web");
    expect(scalar("runtime")).toBe("docker");
    expect(scalar("dockerfilePath")).toBe("./backend/Dockerfile");
    expect(scalar("dockerContext")).toBe("./backend");
    expect(existsSync(join(root, "backend/Dockerfile"))).toBe(true);
    expect(existsSync(join(root, "backend"))).toBe(true);
  });

  it("sets health, plan, region, deploy and build filter", () => {
    expect(scalar("healthCheckPath")).toBe("/actuator/health/liveness");
    const yml = readFileSync(join(root, "backend/src/main/resources/application.yml"), "utf8");
    expect(yml).toMatch(/probes:\s*\n\s*enabled: true/);
    expect(scalar("plan")).toBe("starter");
    expect(scalar("region")).toBe("singapore");
    expect(scalar("autoDeploy")).toBe("true");
    expect(scalar("branch")).toBe("main");
    const paths = Array.from(src.matchAll(/^ {8}- (.+)$/gm)).map((m) => m[1].trim());
    expect(paths).toEqual(["backend/**"]);
  });

  it("keeps secrets as sync:false without values", () => {
    for (const k of ["MONGODB_URI", "JAVA_API_SECRET"]) {
      expect(env(k)?.sync).toBe("false");
      expect(env(k)?.value).toBeUndefined();
    }
    const allow = ["JAVA_API_AUDIENCE", "JAVA_API_ISSUER"];
    for (const e of envVars) {
      if (/SECRET|URI|PASSWORD|TOKEN|KEY/.test(e.key) && !allow.includes(e.key)) {
        expect(e.sync).toBe("false");
        expect(e.value).toBeUndefined();
      }
    }
  });

  it("contains no secret-looking values", () => {
    expect(src).not.toMatch(/mongodb(\+srv)?:\/\//);
    expect(src).not.toMatch(/:\/\/[^\s/:@]+:[^\s@]+@/);
    expect(src).not.toMatch(/[A-Za-z0-9+/=_-]{32,}/);
    expect(src).not.toContain("0.0.0.0/0");
  });

  it("sets non-secret config inline", () => {
    expect(env("JAVA_API_AUDIENCE")?.value).toBe("denotes-java-api");
    expect(env("JAVA_API_ISSUER")?.value).toBe("denotes-web");
    expect(env("LOG_LEVEL")?.value).toBe("INFO");
  });
});
