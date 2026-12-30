import { render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import GuestHome from "../GuestHome";
import { getGuestFaq } from "../guestFeatures";

import { PrivacyLinkProvider } from "../../PrivacyLink";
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
  notes: { tasks: true },
  social: { friends: true, sharedTopics: true },
  interview: { enabled: true, progressTracking: true, jobReadyVerdict: true },
  jobReady: { cvOnboarding: true, interviewFeedback: true },
});

beforeEach(() => {
  mockFlags = allOn();
});

const STEP_TITLES = [
  "Create your account",
  "Upload your CV",
  "Study and organise",
  "Practise interviews",
  "Improve and get the verdict",
];

describe("GuestHome structure", () => {
  it("has one job-ready h1 with a solid accent line, and one Main nav", () => {
    const { container } = render(<GuestHome />);
    const h1s = screen.getAllByRole("heading", { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveAccessibleName("Get job ready, one interview at a time.");
    const accent = h1s[0].querySelector("span") as HTMLElement;
    expect(accent).toHaveTextContent("one interview at a time.");
    expect(accent.className).toContain("text-indigo-300");
    expect(container.innerHTML).not.toMatch(/bg-gradient|bg-clip-text|text-transparent/);
    expect(screen.getAllByRole("navigation", { name: "Main" })).toHaveLength(1);
  });

  it("nav has logo, anchored in-page links hidden below md, Sign in and Get started", () => {
    const { container } = render(<GuestHome />);
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: "denotes" })).toHaveAttribute("href", "/");
    expect(within(nav).getByRole("link", { name: "How it works" })).toHaveAttribute("href", "#how-it-works");
    expect(within(nav).getByRole("link", { name: "What you'll see" })).toHaveAttribute("href", "#examples");
    expect(within(nav).getByRole("link", { name: "FAQ" })).toHaveAttribute("href", "#faq");
    expect(within(nav).getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    expect(within(nav).getByRole("link", { name: "Get started" })).toHaveAttribute("href", "/login?mode=signup");
    const group = within(nav).getByRole("link", { name: "FAQ" }).parentElement as HTMLElement;
    expect(group.className).toContain("hidden");
    expect(group.className).toContain("md:flex");
    for (const id of ["how-it-works", "examples", "faq"]) {
      expect(container.querySelector(`#${id}`)).not.toBeNull();
    }
  });

  it("only links to sections that exist", () => {
    mockFlags = { ...allOn(), interview: { enabled: false }, jobReady: { cvOnboarding: false } };
    render(<GuestHome />);
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: "How it works" })).toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: "What you'll see" })).toBeNull();
    expect(within(nav).queryByRole("link", { name: "FAQ" })).toBeNull();
    expect(document.querySelector("#examples")).toBeNull();
    expect(document.querySelector("#faq")).toBeNull();
  });

  it("puts data-guest-home on the wrapper", () => {
    const { container } = render(<GuestHome />);
    expect(container.firstElementChild).toHaveAttribute("data-guest-home");
  });
});

describe("GuestHome hero", () => {
  it("shows badge, subcopy, CTAs and an example chart with no interactive children", () => {
    render(<GuestHome />);
    expect(screen.getByText("Notes + interview practice, in one place")).toBeInTheDocument();
    expect(screen.getByText(/upload your cv and denotes turns it into study topics/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Get started — it's free" })).toHaveAttribute("href", "/login?mode=signup");
    expect(screen.getByRole("link", { name: /see how it works/i })).toHaveAttribute("href", "#how-it-works");
    const chart = screen.getByRole("img", { name: /^Example job-ready result/ });
    expect(chart).toHaveAccessibleName(/example/i);
    expect(chart.querySelector("a, button, input, textarea")).toBeNull();
    expect(within(chart).getByText("Job ready")).toBeInTheDocument();
    expect(chart).toHaveTextContent("8.0");
    expect(chart.querySelectorAll("svg[aria-hidden='true']").length).toBeGreaterThan(0);
  });

  it("shows the interview variant without verdict wording", () => {
    mockFlags.interview.jobReadyVerdict = false;
    const { container } = render(<GuestHome />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveAccessibleName("Prepare for interviews, one answer at a time.");
    expect(screen.queryByRole("img", { name: /job-ready result/i })).toBeNull();
    expect(container.textContent).not.toMatch(/job ready|verdict/i);
  });

  it("shows the study variant with the Topics preview when interviews are off", () => {
    mockFlags.interview.enabled = false;
    render(<GuestHome />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveAccessibleName("Your notes, organised and connected.");
    expect(screen.getByText(/write topics, link related ideas/i)).toBeInTheDocument();
    const preview = screen.getByRole("img", { name: "Preview of the Topics page" });
    expect(within(preview).getAllByText("Caching strategies").length).toBeGreaterThan(0);
    expect(preview.querySelector("a, button, input, textarea")).toBeNull();
  });
});

describe("GuestHome how it works", () => {
  it("renders an ordered list of five steps in order with the step CTA", () => {
    render(<GuestHome />);
    const section = screen.getByRole("region", { name: /from sign-up to job ready in 5 steps/i });
    const list = within(section).getByRole("list");
    expect(list.tagName).toBe("OL");
    expect(within(section).getAllByRole("listitem")).toHaveLength(5);
    expect(within(section).getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(STEP_TITLES);
    within(section).getAllByRole("listitem").forEach((li, i) => expect(li).toHaveTextContent(String(i + 1)));
    expect(within(section).getByRole("link", { name: "Start with step 1" })).toHaveAttribute("href", "/login?mode=signup");
    expect(list.className).toContain("flex-col");
    expect(list.className).toContain("lg:grid-cols-5");
  });

  it("drops the section, nav link and hero link when fewer than 2 steps remain", () => {
    mockFlags = {};
    render(<GuestHome />);
    expect(screen.queryByRole("link", { name: /how it works/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /see how it works/i })).toBeNull();
    expect(screen.queryByRole("link", { name: "Start with step 1" })).toBeNull();
    expect(document.querySelector("#how-it-works")).toBeNull();
  });

  it("never mentions Google anywhere on the page", () => {
    const { container } = render(<GuestHome />);
    expect(container.textContent).toMatch(/sign up free with email/i);
    expect(container.textContent).not.toMatch(/google/i);
  });
});

describe("GuestHome examples", () => {
  it("renders three labelled example figures with no interactive children", () => {
    render(<GuestHome />);
    const section = screen.getByRole("region", { name: "What you'll see" });
    expect(within(section).getAllByRole("heading", { level: 2 })).toHaveLength(1);
    const figs = within(section).getAllByRole("img");
    expect(figs).toHaveLength(3);
    figs.forEach((f) => {
      expect(f).toHaveAccessibleName(/^Example/);
      expect(f.querySelector("a, button, input, textarea")).toBeNull();
    });
    expect(within(section).getAllByText("Example")).toHaveLength(3);
    expect(within(section).getByText("Topics built from your CV")).toBeInTheDocument();
  });

  it("verdict example has icon + text, and numbers from the threshold", () => {
    render(<GuestHome />);
    const fig = screen.getByRole("img", { name: /job-ready verdict not reached yet/i });
    const badge = within(fig).getByText("Not job ready yet");
    expect(badge.querySelector("svg[aria-hidden='true']")).not.toBeNull();
    expect(within(fig).getByText("Average 7.2, need 8.0 (0.8 to go)")).toBeInTheDocument();
  });

  it("omits the section when no example applies", () => {
    mockFlags = { ...allOn(), interview: { enabled: false }, jobReady: { cvOnboarding: false } };
    render(<GuestHome />);
    expect(screen.queryByRole("region", { name: "What you'll see" })).toBeNull();
  });

  it("shows only the CV example when interviews are off", () => {
    mockFlags.interview.enabled = false;
    render(<GuestHome />);
    expect(screen.getAllByRole("img", { name: /^Example/ })).toHaveLength(1);
  });
});

describe("GuestHome also row", () => {
  it("lists the compact items with aria-hidden icons under an h2", () => {
    render(<GuestHome />);
    const section = screen.getByRole("region", { name: "Also in denotes" });
    const items = within(section).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual([
      "Tasks next to your notes",
      "Share topics with friends",
      "Link related topics",
      "Private by default",
    ]);
    items.forEach((li) => expect(li.querySelector("svg")).toHaveAttribute("aria-hidden", "true"));
  });

  it("keeps only Private with no flags", () => {
    mockFlags = {};
    render(<GuestHome />);
    const section = screen.getByRole("region", { name: "Also in denotes" });
    expect(within(section).getAllByRole("listitem")).toHaveLength(1);
  });
});

describe("GuestHome FAQ", () => {
  it("uses native details/summary matching getGuestFaq, with accurate answers", () => {
    const { container } = render(<GuestHome />);
    const details = container.querySelectorAll("details");
    expect(details).toHaveLength(getGuestFaq(mockFlags).length);
    expect(details).toHaveLength(3);
    details.forEach((d) => expect(d.querySelector("summary")).not.toBeNull());
    const text = within(screen.getByRole("region", { name: "Questions" })).getByText(/mock interviews need a cv/i).textContent;
    expect(text).toContain("5 MB");
    expect(screen.getByText(/last 5 completed mock interviews is 8 or more/i)).toBeInTheDocument();
    expect(screen.getByText(/file name, not the file/i)).toBeInTheDocument();
    container.querySelectorAll("summary").forEach((s) => expect(s.className).toContain("min-h-11"));
  });

  it("is omitted when it has no items", () => {
    mockFlags = {};
    render(<GuestHome />);
    expect(screen.queryByRole("region", { name: "Questions" })).toBeNull();
    expect(document.querySelector("details")).toBeNull();
  });
});

describe("GuestHome CTA, footer, a11y", () => {
  it("shows the job-ready CTA band and a neutral one otherwise", () => {
    const { unmount } = render(<GuestHome />);
    const band = screen.getByRole("region", { name: "Ready for your first mock interview?" });
    expect(within(band).getByRole("link", { name: "Get started" })).toHaveAttribute("href", "/login?mode=signup");
    unmount();
    mockFlags.interview.enabled = false;
    render(<GuestHome />);
    expect(screen.queryByRole("region", { name: "Ready for your first mock interview?" })).toBeNull();
    expect(screen.getByRole("region", { name: "Ready to get started?" })).toBeInTheDocument();
  });

  it("renders the footer with decorative logo and Footer nav links", () => {
    render(<GuestHome />);
    const footer = screen.getByRole("contentinfo");
    expect(footer.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    const nav = within(footer).getByRole("navigation", { name: "Footer" });
    expect(within(nav).getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    expect(within(nav).getByRole("link", { name: "Get started" })).toHaveAttribute("href", "/login?mode=signup");
    expect(within(nav).getByRole("link", { name: /follow on linkedin/i })).toHaveAttribute(
      "href",
      "https://www.linkedin.com/company/144311869/"
    );
  });

  it("AC-1.1 AC-1.2 gives every link a 44px tap target; sign-up links open create account, Sign in opens sign-in", () => {
    const { container } = render(<GuestHome />);
    screen.getAllByRole("link").forEach((l) => expect(l.className).toContain("min-h-11"));
    const signUps = screen.getAllByRole("link", { name: /get started|start with step 1/i });
    expect(signUps).toHaveLength(5); // header, hero, steps, closing band, footer
    signUps.forEach((l) => expect(l).toHaveAttribute("href", "/login?mode=signup"));
    const signIns = screen.getAllByRole("link", { name: "Sign in" });
    expect(signIns).toHaveLength(2);
    signIns.forEach((l) => expect(l).toHaveAttribute("href", "/login"));
    container.querySelectorAll("a").forEach((a) => expect(a.getAttribute("href")).not.toMatch(/register|app-demo/));
  });

  it("has h1, section h2s and step h3s, decorative svgs and no banned classes", () => {
    const { container } = render(<GuestHome />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "From sign-up to job ready in 5 steps",
      "AI mock interview practice",
      "What you'll see",
      "Also in denotes",
      "Questions",
      "Ready for your first mock interview?",
    ]);
    container.querySelectorAll("svg").forEach((s) => expect(s).toHaveAttribute("aria-hidden", "true"));
    expect(container.innerHTML).not.toMatch(/bg-gradient|bg-clip-text|text-transparent|text-slate-500/);
    expect(screen.queryByText(/assistant/i)).toBeNull();
  });
});

describe("GuestHome robustness and SSR", () => {
  it("renders with every flag group missing", () => {
    mockFlags = {};
    render(<GuestHome />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveAccessibleName("Your notes, organised and connected.");
    expect(screen.getByText("Private")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Ready to get started?" })).toBeInTheDocument();
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /steps/i })).toBeNull();
    expect(screen.queryByRole("region", { name: "What you'll see" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Questions" })).toBeNull();
  });

  it("server-renders the h1 and FAQ text", () => {
    const html = renderToString(<GuestHome />);
    expect(html).toContain("Get job ready,");
    expect(html).toContain("Do I need a CV to use denotes?");
    expect(html).toContain("<details");
  });
});

it("links to the privacy page last in the footer, only while published", () => {
  render(<PrivacyLinkProvider published><GuestHome /></PrivacyLinkProvider>);
  const links = within(screen.getByRole("navigation", { name: "Footer" })).getAllByRole("link");
  expect(links[links.length - 1]).toHaveAttribute("href", "/privacy");
});

it("has no privacy link while unpublished", () => {
  render(<GuestHome />);
  expect(screen.queryByRole("link", { name: "Privacy" })).toBeNull();
});
