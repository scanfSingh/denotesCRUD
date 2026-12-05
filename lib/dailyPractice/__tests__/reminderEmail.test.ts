import { buildReminderEmail } from "../reminderEmail";

describe("buildReminderEmail", () => {
  it("has the unsubscribe link in body, text and List-Unsubscribe headers", () => {
    process.env.NEXTAUTH_URL = "https://app.example.com/";
    const e = buildReminderEmail("tok.sig");
    const url = "https://app.example.com/api/practice/unsubscribe?t=tok.sig";
    expect(e.html).toContain(url);
    expect(e.text).toContain(url);
    expect(e.headers["List-Unsubscribe"]).toBe(`<${url}>`);
    expect(e.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(e.subject).not.toContain("@");
  });
});
