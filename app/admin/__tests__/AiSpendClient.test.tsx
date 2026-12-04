import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ProviderSpendSummary } from "@/types/aiSpend";

const mockSet = jest.fn();
const mockReset = jest.fn();
jest.mock("@/app/ai-spend-actions", () => ({
  setAiBudgetCap: (...a: unknown[]) => mockSet(...a),
  resetAiBudgetCap: (...a: unknown[]) => mockReset(...a),
}));

import AiSpendClient from "../components/AiSpendClient";

const p = (over: Partial<ProviderSpendSummary>): ProviderSpendSummary => ({
  provider: "openai",
  label: "OpenAI",
  monthSpendUsd: 1.5,
  cap: 5,
  capSource: "default",
  requests: 12,
  lastMonthUsd: 2.25,
  billingUrl: "platform.openai.com/settings/organization/limits",
  ...over,
});

const providers = [
  p({}),
  p({ provider: "gemini", label: "Gemini", monthSpendUsd: 0, cap: 20, capSource: "env", requests: 0, lastMonthUsd: 0, billingUrl: "aistudio.google.com" }),
  p({ provider: "groq", label: "Groq", monthSpendUsd: 6, cap: 5, capSource: "override", requests: 40, lastMonthUsd: 1, billingUrl: "console.groq.com" }),
];

beforeEach(() => {
  jest.clearAllMocks();
  mockSet.mockResolvedValue({ success: true });
  mockReset.mockResolvedValue({ success: true });
});

const section = (name: string) => screen.getByRole("region", { name });

describe("AiSpendClient content", () => {
  it("renders a meter per provider with correct values", () => {
    render(<AiSpendClient month="2026-12" providers={providers} />);
    const meters = screen.getAllByRole("meter");
    expect(meters).toHaveLength(3);
    expect(meters[0]).toHaveAttribute("aria-valuemin", "0");
    expect(meters[0]).toHaveAttribute("aria-valuemax", "5");
    expect(meters[0]).toHaveAttribute("aria-valuenow", "1.5");
    expect(meters[0]).toHaveAttribute("aria-valuetext", "$1.50 of $5.00");
    // Over cap: now is clamped to the max.
    expect(meters[2]).toHaveAttribute("aria-valuenow", "5");
  });

  it("shows source badge, request count and last month per provider", () => {
    render(<AiSpendClient month="2026-12" providers={providers} />);
    const openai = within(section("OpenAI"));
    expect(openai.getByText("Env default")).toBeInTheDocument();
    expect(openai.getByText("$1.50 of $5.00 this month")).toBeInTheDocument();
    expect(openai.getByText(/12 requests this month/)).toHaveTextContent("Last month $2.25");
    expect(within(section("Groq")).getByText("Admin override")).toBeInTheDocument();
  });

  it("states the figures are estimates and shows plain-text provider links", () => {
    render(<AiSpendClient month="2026-12" providers={providers} />);
    expect(screen.getByText(/Figures are estimates/)).toBeInTheDocument();
    expect(screen.getByText(/provider dashboard is authoritative/)).toBeInTheDocument();
    for (const url of ["platform.openai.com/settings/organization/limits", "aistudio.google.com", "console.groq.com"]) {
      expect(screen.getByRole("link", { name: url })).toHaveAttribute("href", `https://${url}`);
    }
  });

  it("shows Reset only for overridden providers", () => {
    render(<AiSpendClient month="2026-12" providers={providers} />);
    expect(screen.getAllByRole("button", { name: /^Reset .* to default$/ })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Reset Groq to default" })).toBeInTheDocument();
  });
});

describe("AiSpendClient actions", () => {
  it("Save calls setAiBudgetCap with a number and shows a status message", async () => {
    const user = userEvent.setup();
    render(<AiSpendClient month="2026-12" providers={providers} />);
    const input = screen.getByLabelText("OpenAI monthly cap (USD)");
    await user.clear(input);
    await user.type(input, "12.5");
    await user.click(screen.getByRole("button", { name: "Save OpenAI cap" }));
    expect(mockSet).toHaveBeenCalledWith("openai", 12.5);
    expect(await screen.findByRole("status")).toHaveTextContent("OpenAI cap saved: $12.50 per month.");
  });

  it("rejects an empty or out-of-range value without calling the action", async () => {
    const user = userEvent.setup();
    render(<AiSpendClient month="2026-12" providers={providers} />);
    const input = screen.getByLabelText("Gemini monthly cap (USD)");
    await user.clear(input);
    await user.click(screen.getByRole("button", { name: "Save Gemini cap" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("enter a number from 0 to 10000");
    await user.type(input, "10001");
    await user.click(screen.getByRole("button", { name: "Save Gemini cap" }));
    expect(mockSet).not.toHaveBeenCalled();
  });

  it("shows the server error via role=alert", async () => {
    mockSet.mockResolvedValue({ success: false, error: "Unauthorized" });
    const user = userEvent.setup();
    render(<AiSpendClient month="2026-12" providers={providers} />);
    await user.click(screen.getByRole("button", { name: "Save OpenAI cap" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("OpenAI: Unauthorized");
  });

  it("Reset opens a confirm dialog; confirm calls resetAiBudgetCap", async () => {
    const user = userEvent.setup();
    render(<AiSpendClient month="2026-12" providers={providers} />);
    await user.click(screen.getByRole("button", { name: "Reset Groq to default" }));
    expect(screen.getByRole("dialog", { name: "Reset Groq cap?" })).toBeInTheDocument();
    expect(mockReset).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Reset cap" }));
    expect(mockReset).toHaveBeenCalledWith("groq");
  });

  it("Cancel in the confirm dialog does not reset", async () => {
    const user = userEvent.setup();
    render(<AiSpendClient month="2026-12" providers={providers} />);
    await user.click(screen.getByRole("button", { name: "Reset Groq to default" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(mockReset).not.toHaveBeenCalled();
  });
});
