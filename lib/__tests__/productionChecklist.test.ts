/** @jest-environment node */
import * as fs from "fs";
import * as path from "path";

const ROOT = path.resolve(__dirname, "../..");
const checklist = fs.readFileSync(path.join(ROOT, "PRODUCTION_CHECKLIST.md"), "utf8");
const plan = fs.readFileSync(path.join(ROOT, "specs/LAUNCH_PLAN.md"), "utf8");

describe("PRODUCTION_CHECKLIST.md", () => {
  it.each([
    "MONGODB_URI", "NEXTAUTH_SECRET", "AUTH_SECRET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "ADMIN_EMAIL",
    "RESEND_API_KEY", "EMAIL_FROM_RESEND", "CRON_SECRET", "OPENAI_API_KEY", "GEMINI_API_KEY", "GROQ_API_KEY",
    "UPSTASH_VECTOR_REST_URL", "UPSTASH_VECTOR_REST_TOKEN", "RAG_INGEST_SECRET", "AI_BUDGET_*_USD",
    "AI_LIMIT_*_PER_DAY", "NEXT_PUBLIC_FF_*", "NEXT_PUBLIC_FF_INTERVIEW=true",
  ])("lists %s", (name) => {
    expect(checklist).toContain(name);
  });
  it("lists the new flags with defaults and has no value-looking strings", () => {
    expect(checklist).toContain("NEXT_PUBLIC_FF_JOB_MATCH");
    expect(checklist).toContain("NEXT_PUBLIC_FF_ANALYTICS");
    expect(checklist).not.toMatch(/mongodb(\+srv)?:\/\//i);
    expect(checklist).not.toMatch(/\bsk-[A-Za-z0-9]{8,}|AIza[A-Za-z0-9_-]{10,}|gsk_[A-Za-z0-9]{8,}/);
    expect(checklist).not.toMatch(/(KEY|SECRET|TOKEN|URI)\s*=\s*\S+/);
  });
});

describe("PRODUCTION_CHECKLIST.md Atlas check", () => {
  it("asks to verify the Atlas connection after deploy", () => {
    expect(checklist).toMatch(/verify the app connects to Atlas/);
  });
});

describe("PRODUCTION_CHECKLIST.md health check", () => {
  it("names the health address and its two answers", () => {
    expect(checklist).toMatch(/`\/api\/health`.*200 `\{"status":"ok"\}`.*503 `\{"status":"not ok"\}`/);
  });
});

describe("LAUNCH_PLAN.md", () => {
  it("marks Day 5 done and notes the reverted interview change", () => {
    const row = plan.split("\n").find((l) => l.includes("`growth`")) ?? "";
    expect(row).toMatch(/\| done \|$/);
    expect(plan).toContain("interview rounds/practice mode reverted 6 Dec after production glitches; to be re-landed after reproduction");
  });
});
