/**
 * @jest-environment node
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

const WORKFLOWS = path.join(process.cwd(), ".github/workflows");

function read(name: string): string {
  const file = path.join(WORKFLOWS, name);
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

const ci = read("ci.yml");
const uptime = read("uptime.yml");
const deploy = read("deploy-java-api.yml");

/** The text of the first `run: |` block, without its indentation. */
function extractRun(yaml: string): string {
  const lines = yaml.split("\n");
  const start = lines.findIndex((line) => /^\s*run: \|\s*$/.test(line));
  if (start === -1) throw new Error("no run block found");
  const indent = lines[start + 1].search(/\S/);
  const block: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() !== "" && line.search(/\S/) < indent) break;
    block.push(line.slice(indent));
  }
  return block.join("\n");
}

/** `owner/action@sha` for every `uses:` line. */
function usesOf(yaml: string): string[] {
  return Array.from(yaml.matchAll(/uses:\s*(\S+)/g)).map((match) => match[1]);
}

describe("ci.yml", () => {
  it("runs on every pull request and on pushes to main only", () => {
    expect(ci).toMatch(/^on:\n {2}pull_request:\n {2}push:\n {4}branches: \[main\]\n\n/m);
  });

  it("runs install, type check, tests and build in order, and no step may fail quietly", () => {
    const commands = Array.from(ci.matchAll(/^\s*(?:- )?run: (.+)$/gm)).map((match) => match[1]);
    expect(commands).toEqual([
      "npm ci",
      "npx next typegen",
      "npx tsc --noEmit",
      "npm test -- --ci",
      "npm run build",
    ]);
    expect(ci).not.toMatch(/continue-on-error|\|\| true|^\s*(- )?if:/m);
  });

  it("uses Node 22 with the npm cache and leaves no git credentials behind", () => {
    expect(ci).toMatch(/node-version: "22"/);
    expect(ci).toMatch(/cache: npm/);
    expect(ci).toMatch(/persist-credentials: false/);
  });

  it("has read-only access, a time limit and no database address", () => {
    expect(ci).toMatch(/^permissions:\n {2}contents: read\n\n/m);
    expect(ci.match(/permissions:/g)).toHaveLength(1);
    expect(ci).toMatch(/^ {4}timeout-minutes: 20$/m);
    expect(ci).not.toMatch(/MONGODB_URI:/);
  });

  it("cancels superseded pull request runs but never a main run", () => {
    // A shared group would also drop a waiting main run, so each main run gets its own.
    expect(ci).toContain("group: ci-${{ github.event.pull_request.number || github.run_id }}");
    expect(ci).toContain("cancel-in-progress: ${{ github.event_name == 'pull_request' }}");
  });
});

describe("uptime.yml", () => {
  it("runs every 15 minutes off the hour and on demand", () => {
    expect(uptime).toMatch(/^on:\n {2}schedule:\n {4}- cron: "7,22,37,52 \* \* \* \*"\n {2}workflow_dispatch:\n\n/m);
  });

  it("needs no access, no actions and at most 5 minutes", () => {
    expect(uptime).toMatch(/^permissions: \{\}$/m);
    expect(uptime.match(/permissions:/g)).toHaveLength(1);
    expect(usesOf(uptime)).toEqual([]);
    expect(uptime).toMatch(/^ {4}timeout-minutes: 5$/m);
  });

  it("checks the real address by default, 60 seconds apart, 15 seconds each", () => {
    const script = extractRun(uptime);
    expect(script).toContain("${HEALTH_URL:-https://denotes.co.in/api/health}");
    expect(script).toContain("${RETRY_WAIT:-60}");
    expect(script).toContain("--max-time 15");
    expect(script).toContain("--proto-redir '=https'");
    // Only tests override the defaults.
    expect(uptime).not.toMatch(/(HEALTH_URL|RETRY_WAIT):\s/);
  });
});

describe("both workflows", () => {
  it.each([
    ["ci.yml", ci],
    ["uptime.yml", uptime],
  ])("%s uses no secrets and only actions pinned as in the deploy workflow", (_name, yaml) => {
    expect(yaml).not.toBe("");
    expect(yaml).not.toMatch(/secrets\b|github\.token|pull_request_target/);
    for (const uses of usesOf(yaml)) {
      expect(uses).toMatch(/@[0-9a-f]{40}$/);
      expect(usesOf(deploy)).toContain(uses);
    }
  });
});

describe("uptime script", () => {
  const FAILURE = "::error::denotes.co.in is not healthy";
  const OK = '{"status":"ok"}';

  type Reply = { status: number; body?: string; location?: string; drop?: boolean };

  let dir: string;
  let certFile: string;
  let httpServer: http.Server;
  let httpsServer: https.Server;
  let httpUrl: string;
  let httpsUrl: string;
  let replies: Reply[];
  let requests: string[];

  // Answers with the next reply; the last one repeats.
  const handler: http.RequestListener = (req, res) => {
    requests.push(req.url ?? "");
    const reply = replies.length > 1 ? replies.shift()! : replies[0];
    if (reply.drop) {
      req.socket.destroy();
      return;
    }
    res.writeHead(reply.status, reply.location ? { location: reply.location } : {});
    res.end(reply.body ?? "");
  };

  const listen = (server: http.Server | https.Server) =>
    new Promise<number>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port));
    });

  beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), "uptime-"));
    certFile = path.join(dir, "cert.pem");
    const keyFile = path.join(dir, "key.pem");
    // A throwaway certificate, so redirects are tested over real HTTPS.
    execFileSync(
      "openssl",
      ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "2",
        "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1", "-keyout", keyFile, "-out", certFile],
      { stdio: "pipe" },
    );
    httpServer = http.createServer(handler);
    httpsServer = https.createServer({ key: readFileSync(keyFile), cert: readFileSync(certFile) }, handler);
    httpUrl = `http://127.0.0.1:${await listen(httpServer)}`;
    httpsUrl = `https://127.0.0.1:${await listen(httpsServer)}`;
  });

  afterAll(async () => {
    for (const server of [httpServer, httpsServer]) {
      if (!server) continue;
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
    rmSync(dir, { recursive: true, force: true });
  });

  beforeEach(() => {
    requests = [];
  });

  function run(...next: Reply[]): Promise<{ code: number | null; output: string }> {
    replies = next;
    return new Promise((resolve, reject) => {
      const child = spawn("bash", ["-e", "-c", extractRun(uptime)], {
        // A fresh environment: no proxy variables and no personal curl settings.
        env: {
          PATH: process.env.PATH,
          HOME: dir,
          CURL_CA_BUNDLE: certFile,
          HEALTH_URL: `${httpUrl}/api/health`,
          RETRY_WAIT: "0",
        } as unknown as NodeJS.ProcessEnv,
        stdio: ["ignore", "pipe", "pipe"],
      });
      let output = "";
      child.stdout.on("data", (chunk) => (output += chunk));
      child.stderr.on("data", (chunk) => (output += chunk));
      child.on("error", reject);
      child.on("close", (code) => resolve({ code, output }));
    });
  }

  it("passes on the first healthy reply", async () => {
    const { code, output } = await run({ status: 200, body: OK });
    expect(code).toBe(0);
    expect(requests).toEqual(["/api/health"]);
    expect(output).not.toContain("::error::");
    expect(output).not.toContain(OK);
  });

  it("follows an HTTPS redirect", async () => {
    const { code } = await run(
      { status: 308, location: `${httpsUrl}/moved` },
      { status: 200, body: OK },
    );
    expect(code).toBe(0);
    expect(requests).toEqual(["/api/health", "/moved"]);
  });

  it("does not follow a redirect to plain HTTP", async () => {
    const { code, output } = await run({ status: 308, location: `${httpUrl}/moved` });
    expect(code).toBe(1);
    expect(requests).toEqual(["/api/health", "/api/health", "/api/health"]);
    expect(output).toContain(FAILURE);
  });

  it("passes when the third try works", async () => {
    const { code, output } = await run({ status: 200, drop: true }, { status: 503 }, { status: 200, body: OK });
    expect(code).toBe(0);
    expect(requests).toHaveLength(3);
    expect(output).not.toContain("::error::");
  });

  it.each<[string, Reply]>([
    ["503 with not ok", { status: 503, body: '{"status":"not ok","detail":"BODY-MARKER"}' }],
    ["200 with not ok", { status: 200, body: '{"status":"not ok","detail":"BODY-MARKER"}' }],
    ["500 with an ok body", { status: 500, body: '{"status":"ok","detail":"BODY-MARKER"}' }],
    ["an HTML page with 200", { status: 200, body: "<html><body>BODY-MARKER ok</body></html>" }],
    ["a dropped connection", { status: 200, drop: true }],
  ])("fails after three tries on %s, without printing the reply", async (_name, reply) => {
    const { code, output } = await run(reply);
    expect(code).toBe(1);
    expect(requests).toHaveLength(3);
    expect(output.trimEnd().split("\n").pop()).toBe(FAILURE);
    expect(output).not.toContain("BODY-MARKER");
  });
});
