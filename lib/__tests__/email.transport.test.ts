/** @jest-environment node */
// Builds messages with the real nodemailer; only the network transport is replaced by an in-memory one.
interface SentInfo {
  message: Buffer;
  envelope: { from: string; to: string[] };
}

const mockSent: SentInfo[] = [];
const mockCreateOptions: unknown[] = [];
let mockTransportError: Error | null = null;

jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logger: { info: jest.fn(), warn: jest.fn() } }));
jest.mock("nodemailer", () => {
  const actual = jest.requireActual("nodemailer");
  const real = actual.default ?? actual;
  return {
    __esModule: true,
    default: {
      createTransport: (options: unknown) => {
        mockCreateOptions.push(options);
        if (mockTransportError) {
          const error = mockTransportError;
          return real.createTransport({
            name: "failing",
            version: "1.0.0",
            send: (_mail: unknown, done: (err: Error) => void) => done(error),
          });
        }
        const transport = real.createTransport({ streamTransport: true, buffer: true });
        return {
          sendMail: async (mail: unknown) => {
            const info = await transport.sendMail(mail);
            mockSent.push(info);
            return info;
          },
        };
      },
    },
  };
});

import { logError } from "@/lib/logger";
import { sendEmail, sendPasswordResetEmail } from "../email";

const KEYS = ["RESEND_API_KEY", "EMAIL_FROM_RESEND", "EMAIL_FROM", "EMAIL_PASSWORD", "EMAIL_APP_PASSWORD"];
const saved: Record<string, string | undefined> = {};

const decodeQp = (value: string): Buffer =>
  Buffer.from(
    value.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))),
    "latin1"
  );

/** Unfolded header value with RFC 2047 encoded words decoded. */
function header(raw: string, name: string): string | undefined {
  const head = raw.slice(0, raw.indexOf("\r\n\r\n")).replace(/\r\n[ \t]+/g, " ");
  const line = head.split("\r\n").find((l) => l.toLowerCase().startsWith(`${name.toLowerCase()}:`));
  return line
    ?.slice(name.length + 1)
    .trim()
    .replace(/\?=\s+=\?/g, "?==?")
    .replace(/=\?UTF-8\?([BQ])\?([^?]*)\?=/gi, (_, enc, text) =>
      (enc.toUpperCase() === "B" ? Buffer.from(text, "base64") : decodeQp(text.replace(/_/g, " "))).toString("utf8")
    );
}

/** Decoded body of the first MIME part with the given content type. */
function part(raw: string, type: string): string {
  const boundary = /boundary="?([^"\r\n;]+)"?/.exec(raw)?.[1];
  const found = raw.split(`--${boundary}`).find((p) => new RegExp(`^\\r\\nContent-Type: ${type}`, "im").test(p));
  if (!found) throw new Error(`No ${type} part`);
  const split = found.indexOf("\r\n\r\n");
  const body = found.slice(split + 4);
  const encoding = /Content-Transfer-Encoding: (\S+)/i.exec(found.slice(0, split))?.[1]?.toLowerCase();
  if (encoding === "base64") return Buffer.from(body, "base64").toString("utf8").trim();
  return (encoding === "quoted-printable" ? decodeQp(body).toString("utf8") : body).trim();
}

beforeEach(() => {
  mockSent.length = 0;
  mockCreateOptions.length = 0;
  mockTransportError = null;
  jest.clearAllMocks();
  for (const k of KEYS) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
  process.env.EMAIL_FROM = "sender@example.org";
  process.env.EMAIL_PASSWORD = "dummy";
});
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe("email messages built by nodemailer", () => {
  it("addresses the message and carries subject, HTML, text and extra headers", async () => {
    const ok = await sendEmail({
      to: "reader@example.com",
      subject: "Weekly summary",
      html: "<p>Hello &amp; welcome</p>",
      headers: { "List-Unsubscribe": "<https://example.org/u>" },
    });

    expect(ok).toBe(true);
    expect(mockCreateOptions).toEqual([{ service: "gmail", auth: { user: "sender@example.org", pass: "dummy" } }]);
    expect(mockSent).toHaveLength(1);
    const raw = mockSent[0].message.toString("utf8");
    expect(mockSent[0].envelope).toEqual({ from: "sender@example.org", to: ["reader@example.com"] });
    expect(header(raw, "To")).toBe("reader@example.com");
    expect(header(raw, "From")).toMatch(/^"?Denotes App"? <sender@example\.org>$/);
    expect(header(raw, "Subject")).toBe("Weekly summary");
    expect(header(raw, "List-Unsubscribe")).toBe("<https://example.org/u>");
    expect(part(raw, "text/html")).toBe("<p>Hello &amp; welcome</p>");
    expect(part(raw, "text/plain")).toBe("Hello & welcome");
  });

  it("encodes a non-ASCII subject and body so they decode unchanged", async () => {
    const subject = "R\u00e9sum\u00e9 \u2013 \u65e5\u672c\u8a9e \u{1F4DD} and enough extra text to need more than one encoded word";
    const html = "<p>Caf\u00e9 \u65e5\u672c\u8a9e \u{1F4DD}</p>";
    expect(await sendEmail({ to: "reader@example.com", subject, html })).toBe(true);
    const raw = mockSent[0].message.toString("utf8");
    expect(/^[\x00-\x7f]*$/.test(raw)).toBe(true);
    expect(header(raw, "Subject")).toBe(subject);
    expect(part(raw, "text/html")).toBe(html);
  });

  it("does not let line breaks in the subject add headers", async () => {
    await sendEmail({ to: "reader@example.com", subject: "Hi\r\nBcc: other@example.com", html: "<p>x</p>" });
    const raw = mockSent[0].message.toString("utf8");
    expect(header(raw, "Bcc")).toBeUndefined();
    expect(mockSent[0].envelope.to).toEqual(["reader@example.com"]);
  });

  it("keeps the full reset link in the HTML body", async () => {
    const url = "https://example.org/reset-password?token=abc123&email=reader%40example.com";
    expect(await sendPasswordResetEmail("reader@example.com", url, "abc123")).toBe(true);
    const raw = mockSent[0].message.toString("utf8");
    expect(header(raw, "Subject")).toBe("Password Reset Request - Denotes App");
    expect(part(raw, "text/html")).toContain(`<a href="${url}"`);
    expect(part(raw, "text/html")).toContain("This link will expire in 1 hour.");
  });

  it("returns false and logs when the transport fails", async () => {
    mockTransportError = new Error("smtp down");
    expect(await sendEmail({ to: "reader@example.com", subject: "s", html: "<p>x</p>" })).toBe(false);
    expect(logError).toHaveBeenCalledWith("provider/smtp", mockTransportError, { provider: "smtp", operation: "sendMail" });
  });
});
