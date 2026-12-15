import { readFileSync } from "fs";
import { join } from "path";

const text = readFileSync(join(__dirname, "..", "..", "backend", "Dockerfile"), "utf8");

describe("backend/Dockerfile", () => {
  it("runs as a non-root user", () => {
    const users = text.split("\n").filter((l) => /^USER\s+/.test(l));
    expect(users.length).toBeGreaterThan(0);
    expect(users[users.length - 1]).not.toMatch(/root|^USER\s+0/);
  });
  it("uses a JRE 21 runtime stage and exposes 8080", () => {
    expect(text).toMatch(/FROM\s+eclipse-temurin:21-jre/);
    expect(text).toMatch(/EXPOSE\s+8080/);
    expect(text).not.toMatch(/^ENV\s+SERVER_PORT/m);
  });
  it("contains no secrets", () => {
    expect(text).not.toMatch(/MONGODB_URI\s*=|JAVA_API_SECRET\s*=/);
  });
});
