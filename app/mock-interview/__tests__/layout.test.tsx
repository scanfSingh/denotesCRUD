import { render, screen } from "@testing-library/react";
import { auth } from "@/lib/auth";
import { AI_DEADLINE_MS, QUESTION_LEASE_MS, SCORING_LEASE_MS } from "@/lib/interview/finishConfig";
import Layout, { generateMetadata, maxDuration } from "../layout";

jest.mock("@/lib/auth", () => ({ auth: jest.fn() }));
let mockEnabled = true;
jest.mock("@/app/feature-flags-actions", () => ({
  getAllFeatureFlags: jest.fn(async () => {
    const { featureFlags } = jest.requireActual("@/lib/featureFlags");
    return { ...featureFlags, interview: { ...featureFlags.interview, enabled: mockEnabled } };
  }),
}));

jest.mock("@/lib/privacy/settings", () => ({ getPublishedPrivacy: jest.fn(async () => ({})) }));

const mockAuth = auth as jest.Mock;
const show = async () => render(<>{await Layout({ children: <div data-testid="app" /> })}</>);

beforeEach(() => {
  mockEnabled = true;
  mockAuth.mockReset().mockResolvedValue(null);
});

describe("/mock-interview layout", () => {
  it("shows guests the landing page with FAQ JSON-LD instead of the app", async () => {
    const { container } = await show();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Free AI mock interview practice online");
    expect(screen.queryByTestId("app")).toBeNull();
    expect(container.querySelector('script[type="application/ld+json"]')?.innerHTML).toContain("FAQPage");
  });

  it("gives the page and the structured data the same way to remove the CV copy", async () => {
    const { container } = await show();
    const answer = screen.getByText(/We store the text extracted from it/).textContent!;
    expect(answer).toContain("choose Delete CV");
    expect(container.querySelector('script[type="application/ld+json"]')?.innerHTML).toContain(answer);
  });

  it.each([
    ["signed in", true, { user: { id: "u1" } }],
    ["the flag is off", false, null],
  ])("renders the app unchanged when %s", async (_n, enabled, session) => {
    mockEnabled = enabled;
    mockAuth.mockResolvedValue(session);
    const { container } = await show();
    expect(screen.getByTestId("app")).toBeInTheDocument();
    expect(screen.queryByRole("heading")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
  });

  it("treats a session read error as signed out", async () => {
    mockAuth.mockRejectedValue(new Error("x"));
    await show();
    expect(screen.queryByTestId("app")).toBeNull();
  });
});

describe("/mock-interview metadata", () => {
  it("is indexable with its own title, canonical and share image", async () => {
    const meta = await generateMetadata();
    expect(meta.title).toEqual({ absolute: "Free AI Mock Interview Practice Online | denotes" });
    expect(meta.description).toBeTruthy();
    expect(meta.alternates).toEqual({ canonical: "https://denotes.co.in/mock-interview" });
    expect(meta.robots).toMatchObject({ index: true, follow: true });
    expect(meta.openGraph).toMatchObject({ images: [{ url: "/mock-interview/opengraph-image" }] });
    expect(meta.twitter).toMatchObject({ images: ["/mock-interview/opengraph-image"] });
  });

  it("is noindex with the flag off", async () => {
    mockEnabled = false;
    expect((await generateMetadata()).robots).toEqual({ index: false, follow: true });
  });
});

it("allows 60 seconds: longer than one AI attempt, shorter than both leases", () => {
  expect(maxDuration).toBe(60);
  expect(maxDuration * 1000).toBeGreaterThan(AI_DEADLINE_MS);
  expect(maxDuration * 1000).toBeLessThan(SCORING_LEASE_MS);
  expect(maxDuration * 1000).toBeLessThan(QUESTION_LEASE_MS);
});
