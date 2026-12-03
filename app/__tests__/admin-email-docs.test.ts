import { readFileSync } from "fs";
import { join } from "path";

const read = (f: string) => readFileSync(join(process.cwd(), f), "utf8");

describe("admin email docs", () => {
  it.each(["QUICK_START.md", "SECURITY_NOTES.md"])("%s documents ADMIN_EMAIL", (f) => {
    const doc = read(f);
    expect(doc).toContain("ADMIN_EMAIL");
    expect(doc).toMatch(/comma/i);
    expect(doc).toMatch(/no default/i);
    expect(doc).toContain("isAdmin");
  });

  it("SECURITY_NOTES.md records both former follow-ups as resolved", () => {
    const doc = read("SECURITY_NOTES.md");
    expect(doc).toContain("email_not_verified");
    expect(doc).toMatch(/squatter/i);
    expect(doc).toMatch(/\(resolved\)/);
  });

  it("SKILL.md lists ADMIN_EMAIL", () => {
    expect(read(".claude/skills/denotes-project/SKILL.md")).toContain("`ADMIN_EMAIL`");
  });

  it("RAG_CHAT_SETUP.md no longer references ADMIN_EMAILS", () => {
    expect(read("RAG_CHAT_SETUP.md")).not.toContain("ADMIN_EMAILS");
  });

  it("no doc or source defaults to the example admin address", () => {
    for (const f of ["QUICK_START.md", "SECURITY_NOTES.md", "RAG_CHAT_SETUP.md", "app/actions.ts", "lib/admin/adminEmails.ts"]) {
      expect(read(f)).not.toContain("admin@example.com");
    }
  });
});
