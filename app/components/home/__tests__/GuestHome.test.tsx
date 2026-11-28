import { render, screen, within } from "@testing-library/react";
import GuestHome from "../GuestHome";

let mockFlags: Record<string, Record<string, boolean>>;
jest.mock("@/app/components/FeatureFlagsProvider", () => ({
  useFeatureFlags: () => mockFlags,
}));
// GuestHome imports the provider via a relative path; mock that specifier too.
jest.mock("../../FeatureFlagsProvider", () => ({
  useFeatureFlags: () => mockFlags,
}));

const allOn = () => ({
  topics: { enabled: true, sharing: true },
  notes: { tasks: true, richTextEditor: true },
  social: { friends: true, sharedTopics: true },
  interview: { enabled: true, progressTracking: true, learningPlan: true },
});

beforeEach(() => {
  mockFlags = allOn();
});

describe("GuestHome", () => {
  it("has one h1 and one Main nav with logo, Sign in and Get started", () => {
    render(<GuestHome />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const navs = screen.getAllByRole("navigation", { name: "Main" });
    expect(navs).toHaveLength(1);
    expect(within(navs[0]).getByRole("link", { name: "denotes" })).toHaveAttribute("href", "/");
    expect(within(navs[0]).getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    expect(within(navs[0]).getByRole("link", { name: "Get started" })).toHaveAttribute("href", "/login");
  });

  it("points every Sign in / Get started link to /login and no link to missing routes", () => {
    const { container } = render(<GuestHome />);
    const started = screen.getAllByRole("link", { name: /get started/i });
    expect(started.length).toBeGreaterThanOrEqual(3);
    expect(started).toHaveLength(4);
    [...started, ...screen.getAllByRole("link", { name: /sign in/i })].forEach((l) =>
      expect(l).toHaveAttribute("href", "/login")
    );
    container.querySelectorAll("a").forEach((a) => expect(a.getAttribute("href")).not.toMatch(/register|signup|app-demo/));
  });

  it("shows the interview sentence only when interview.enabled is on", () => {
    const { unmount } = render(<GuestHome />);
    expect(screen.getByText(/see exactly what to revise next/i)).toBeInTheDocument();
    unmount();
    mockFlags.interview.enabled = false;
    render(<GuestHome />);
    expect(screen.queryByText(/see exactly what to revise next/i)).toBeNull();
    expect(screen.getByText(/share with friends\./i)).toBeInTheDocument();
  });

  it("renders a labelled, sample-only preview with no interactive children", () => {
    render(<GuestHome />);
    const preview = screen.getByRole("img", { name: "Preview of the Topics page" });
    expect(within(preview).getAllByText("Caching strategies").length).toBeGreaterThan(0);
    expect(preview.querySelector("a, button, input, textarea")).toBeNull();
  });

  it("renders the features section with six h3 cards in order, aria-hidden icons and list items", () => {
    render(<GuestHome />);
    const section = screen.getByRole("region", { name: "Everything for learning in one place" });
    expect(within(section).getByRole("heading", { level: 2 })).toHaveTextContent("Everything for learning in one place");
    expect(within(section).getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Topics & subjects",
      "Linked ideas",
      "Tasks",
      "Share with friends",
      "Mock interviews",
      "Private by default",
    ]);
    const items = within(section).getAllByRole("listitem");
    expect(items).toHaveLength(6);
    items.forEach((li) => expect(li.querySelector("svg")).toHaveAttribute("aria-hidden", "true"));
  });

  it("hides cards by flag but always shows Private by default", () => {
    mockFlags = { ...allOn(), interview: { enabled: false } };
    render(<GuestHome />);
    expect(screen.queryByRole("heading", { name: "Mock interviews" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Private by default" })).toBeInTheDocument();
  });

  it("tolerates missing flag groups", () => {
    mockFlags = {};
    render(<GuestHome />);
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(1);
  });

  it("renders the CTA band with a Get started link to /login", () => {
    render(<GuestHome />);
    const region = screen.getByRole("region", { name: "Ready to bring your notes together?" });
    expect(within(region).getByText("Create a free account in under a minute.")).toBeInTheDocument();
    expect(within(region).getByRole("link", { name: "Get started" })).toHaveAttribute("href", "/login");
  });

  it("renders the footer with decorative logo, wordmark and Footer nav links", () => {
    render(<GuestHome />);
    const footer = screen.getByRole("contentinfo");
    expect(footer.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(within(footer).getByText("denotes")).toBeInTheDocument();
    const nav = within(footer).getByRole("navigation", { name: "Footer" });
    expect(within(nav).getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    expect(within(nav).getByRole("link", { name: "Get started" })).toHaveAttribute("href", "/login");
  });

  it("has no gradients, slate-500, status pill, Demo link or assistant wording", () => {
    const { container } = render(<GuestHome />);
    expect(container.innerHTML).not.toMatch(/bg-gradient|bg-clip-text|text-transparent|text-slate-500/);
    expect(screen.queryByText("Connected")).toBeNull();
    expect(screen.queryByText(/connection failed/i)).toBeNull();
    expect(screen.queryByRole("link", { name: /demo/i })).toBeNull();
    expect(screen.queryByText(/assistant/i)).toBeNull();
  });

  it("uses 44px tap targets and the responsive layout classes (class assertions only)", () => {
    render(<GuestHome />);
    screen.getAllByRole("link").forEach((l) => expect(l.className).toContain("min-h-11"));
    const list = screen.getByRole("list");
    expect(list.className).toContain("grid-cols-1");
    expect(list.className).toContain("sm:grid-cols-2");
    expect(list.className).toContain("lg:grid-cols-3");
    const hero = screen.getByRole("region", { name: "Your notes, organised and connected." });
    expect(hero.className).toContain("flex-col");
    expect(hero.className).toContain("lg:flex-row");
  });
});
