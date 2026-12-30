/**
 * @jest-environment jsdom
 */
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";

const mockNotFound = jest.fn(() => {
  throw new Error("NOT_FOUND");
});
jest.mock("next/navigation", () => ({ notFound: () => mockNotFound() }));
const mockPublished = jest.fn();
jest.mock("@/lib/privacy/settings", () => ({ getPublishedPrivacy: () => mockPublished() }));
const mockFlags = jest.fn();
jest.mock("@/lib/export/enabled", () => ({ resolvedFlags: () => mockFlags() }));

import { featureFlags } from "@/lib/featureFlags";
import PrivacyPage, { generateMetadata } from "../page";

const values = { operatorName: "Operator <b>A & B</b>", contactEmail: "contact@example.com", cvRetention: "Line one\nLine two" };
const set = (cv: boolean, deletion: boolean) =>
  mockFlags.mockResolvedValue({
    ...featureFlags,
    jobReady: { ...featureFlags.jobReady, cvOnboarding: cv },
    topics: { ...featureFlags.topics, enabled: true },
    account: { selfDeletion: deletion },
  });

const show = async () => render(await PrivacyPage()).container.textContent ?? "";

beforeEach(() => {
  mockNotFound.mockClear();
  mockPublished.mockResolvedValue(values);
  set(true, true);
});

it("is not found while unpublished", async () => {
  mockPublished.mockResolvedValue(null);
  await expect(PrivacyPage()).rejects.toThrow("NOT_FOUND");
});

it("is indexable only while published", async () => {
  expect(await generateMetadata()).toMatchObject({ robots: { index: true } });
  mockPublished.mockResolvedValue(null);
  expect(await generateMetadata()).not.toHaveProperty("robots");
});

it("shows the owner's values exactly, as text", async () => {
  const { container } = render(await PrivacyPage());
  expect(container.textContent).toContain("denotes is run by Operator <b>A & B</b>.");
  expect(container.textContent).toContain("Questions about your data: contact@example.com.");
  expect(container.querySelector("b")).toBeNull();
  expect(container.querySelector('a[href^="mailto:"]')).toBeNull();
  expect(screen.getByText(/Line one/).textContent).toBe(values.cvRetention);
  expect(container.textContent).toContain("denotes does not delete CVs automatically.");
});

it("has the sections, each linked from the list at the top", async () => {
  const { container } = render(await PrivacyPage());
  const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
  expect(headings).toEqual([
    "Who runs denotes",
    "What is stored and why",
    "Services that receive your data",
    "Cookies and browser storage",
    "What admins can see",
    "Your CV",
    "How long CVs are kept",
    "Download your data",
    "Remove your CV or delete your account",
  ]);
  const targets = Array.from(container.querySelectorAll('nav a[href^="#"]')).map((a) => a.getAttribute("href")!.slice(1));
  expect(targets).toHaveLength(headings.length);
  for (const id of targets) expect(container.querySelector(`h2#${id}`)).not.toBeNull();
});

it("names what is stored, the services and what admins see", async () => {
  const text = await show();
  for (const part of [
    "last signed in",
    "AI requests",
    "with each mock interview",
    "Google Gemini",
    "Groq",
    "OpenAI",
    "speech recognition",
    "Hugging Face",
    "jsDelivr",
    "Resend",
    "Gmail",
    "Vercel Web Analytics",
    "Amazon Web Services",
    "MongoDB",
    "Upstash",
    "Sign in with Google",
    "sign-in cookie",
    "theme",
    "AI chat",
    "Admins can see",
    "how many topics, notes and tasks",
  ]) {
    expect(text).toContain(part);
  }
  expect(text).not.toMatch(/compliant|GDPR|guarantee|never shared/i);
});

it("AC-0.7 describes the sign-in records and how long they are kept", async () => {
  expect(await show()).toContain(
    "Security records that limit repeated requests and remember connections where your password was accepted. They hold one-way codes of your email address, account id or IP address. Counters expire on their own after about an hour, remembered connections after 30 days."
  );
});

it.each([
  [true, true],
  [true, false],
  [false, true],
  [false, false],
])("names only the ways that are on (CV removal %s, deletion %s)", async (cv, deletion) => {
  set(cv, deletion);
  const text = await show();
  expect(text.includes("choose Delete CV")).toBe(cv);
  expect(text.includes("To ask for your CV to be removed, write to contact@example.com.")).toBe(!cv);
  expect(text.includes("choose Delete my account")).toBe(deletion);
  expect(text.includes("A few records without your name, address or content are kept.")).toBe(deletion);
  expect(text.includes("To ask about deleting your account, write to contact@example.com.")).toBe(!deletion);
});
