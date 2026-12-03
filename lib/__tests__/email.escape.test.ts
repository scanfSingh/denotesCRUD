/** @jest-environment node */
const mockSendMail = jest.fn().mockResolvedValue({ messageId: "m" });
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logger: { info: jest.fn() } }));
jest.mock("nodemailer", () => ({
  __esModule: true,
  default: { createTransport: () => ({ sendMail: (...a: unknown[]) => mockSendMail(...a) }) },
}));

import {
  sendTopicSharedEmail,
  sendFriendRequestEmail,
  sendTaskAssignedEmail,
  sendVerificationEmail,
  sendPasswordResetEmail,
} from "../email";

const EVIL = '<script>alert(1)</script>"><img src=x onerror=alert(1)>';
const sent = () => mockSendMail.mock.calls[0][0] as { html: string; text: string };

beforeEach(() => {
  jest.clearAllMocks();
  process.env.EMAIL_PASSWORD = "pw";
  process.env.EMAIL_FROM = "sender@example.org";
});

function expectEscaped(html: string) {
  expect(html).not.toContain("<script>alert");
  expect(html).not.toContain("<img src=x");
  expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  expect(html).toContain("&quot;&gt;&lt;img src=x onerror=alert(1)&gt;");
}

describe("email HTML escaping", () => {
  it("sendTopicSharedEmail escapes names and topic titles", async () => {
    await sendTopicSharedEmail("a@example.com", EVIL, EVIL, [EVIL, "Normal & fine"]);
    const { html } = sent();
    expectEscaped(html);
    expect(html).toContain("Normal &amp; fine");
    expect(html).toContain("/topics?mode=view&shared=1");
  });

  it("sendFriendRequestEmail escapes names", async () => {
    await sendFriendRequestEmail("a@example.com", EVIL, EVIL);
    expectEscaped(sent().html);
  });

  it("sendTaskAssignedEmail escapes names, title and description", async () => {
    await sendTaskAssignedEmail("a@example.com", EVIL, EVIL, EVIL, EVIL);
    const { html } = sent();
    expectEscaped(html);
    expect(html.split("&lt;script&gt;alert(1)&lt;/script&gt;").length - 1).toBe(4);
  });

  it("omits the description block when there is none", async () => {
    await sendTaskAssignedEmail("a@example.com", "Ann", "Bob", "Do it");
    expect(sent().html).not.toContain("color: #666; font-size: 14px;");
    expect(sent().html).toContain("Do it");
  });

  it("sendVerificationEmail escapes the name; URLs cannot break out of the href", async () => {
    await sendVerificationEmail("a@example.com", EVIL, 'tok"><script>x</script>');
    const { html } = sent();
    expect(html).not.toContain("<script>");
    expect(html).not.toContain('tok"><');
  });

  it("sendPasswordResetEmail escapes the reset URL in href and text", async () => {
    await sendPasswordResetEmail("a@example.com", 'https://x.y/?t="><script>1</script>', "t");
    const { html } = sent();
    expect(html).not.toContain("<script>");
    expect(html).toContain("&quot;&gt;&lt;script&gt;");
  });

  it("leaves legitimate text unchanged", async () => {
    await sendFriendRequestEmail("a@example.com", "Ann", "Bob Smith");
    const { html } = sent();
    expect(html).toContain("Hi Ann,");
    expect(html).toContain("<strong>Bob Smith</strong>");
  });

  it("text fallback has no markup and decodes escaped user text once", async () => {
    await sendTaskAssignedEmail("a@example.com", "Ann", "Bob", "A & B <ok>", "&lt;literal&gt;");
    const { text } = sent();
    expect(text).not.toMatch(/<(div|p|h3|body|style)/);
    expect(text).toContain("A & B <ok>");
    expect(text).toContain("&lt;literal&gt;");
    expect(text).not.toContain("font-family");
  });
});
