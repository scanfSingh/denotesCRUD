import { render, screen } from "@testing-library/react";

import { PrivacyLinkProvider } from "@/app/components/PrivacyLink";
const mockRedirect = jest.fn((url: string) => {
  throw new Error(`redirect:${url}`);
});
jest.mock("next/navigation", () => ({ redirect: (url: string) => mockRedirect(url) }));

import AccountDeletedPage from "../page";

const saved = process.env.CRON_SECRET;
afterEach(() => {
  if (saved === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = saved;
});

const show = async (state?: string) =>
  render(await AccountDeletedPage({ searchParams: Promise.resolve({ state }) }));

const AUTO = "We'll try again automatically, usually within a day.";

it.each([undefined, "nope", "__proto__"])("redirects home for state %s", async (state) => {
  await expect(show(state)).rejects.toThrow("redirect:/");
});

it("says the account was deleted, without saying everything was", async () => {
  process.env.CRON_SECRET = "s";
  const { container } = await show("done");
  const h1 = screen.getByRole("heading", { level: 1, name: "Your account was deleted" });
  expect(h1).toHaveFocus();
  expect(
    screen.getByText("Copies in our providers' backups and logs, and emails already sent, are not removed at once."),
  ).toBeInTheDocument();
  expect(screen.getByText("You can sign up again with the same address. You'll start with an empty account.")).toBeInTheDocument();
  expect(screen.queryByText(AUTO)).toBeNull();
  expect(container).not.toHaveTextContent(/everything was deleted/i);
  expect(screen.getByRole("link", { name: "Go to the home page" })).toHaveAttribute("href", "/");
});

it.each([
  ["pending", "Your account can't be used any more. One part isn't deleted yet: copies held by an outside service.", "Contact the person who runs this site to finish it."],
  ["unfinished", "Deletion isn't finished yet. Your account can't be used, and your report card and shared links no longer work.", "To finish it, try signing in with your old details."],
])("%s depends on whether scheduled jobs are set up", async (state, body, manual) => {
  process.env.CRON_SECRET = "s";
  const first = await show(state);
  expect(screen.getByRole("heading", { level: 1, name: "Your account is closed" })).toBeInTheDocument();
  expect(screen.getByText(body)).toBeInTheDocument();
  expect(screen.getByText(AUTO)).toBeInTheDocument();
  expect(screen.queryByText(manual)).toBeNull();
  first.unmount();
  delete process.env.CRON_SECRET;
  await show(state);
  expect(screen.getByText(manual)).toBeInTheDocument();
  expect(screen.queryByText(AUTO)).toBeNull();
});

it("also links to the privacy page while published", async () => {
  render(<PrivacyLinkProvider published>{await AccountDeletedPage({ searchParams: Promise.resolve({ state: "done" }) })}</PrivacyLinkProvider>);
  expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
});
