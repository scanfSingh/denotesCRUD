import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import PracticeReminderToggle from "../PracticeReminderToggle";
import { getPracticeReminderPref, setPracticeReminderPref } from "@/app/daily-practice-actions";

let flags: Record<string, Record<string, boolean>>;
jest.mock("@/app/components/FeatureFlagsProvider", () => ({ useFeatureFlags: () => flags }));
jest.mock("@/app/daily-practice-actions", () => ({ getPracticeReminderPref: jest.fn(), setPracticeReminderPref: jest.fn() }));

const get = getPracticeReminderPref as jest.Mock;
const set = setPracticeReminderPref as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  flags = { dailyPractice: { enabled: true, reminders: true } };
  get.mockResolvedValue({ enabled: true });
  set.mockResolvedValue({ success: true });
});

describe("PracticeReminderToggle", () => {
  it("is hidden when either flag is off", () => {
    flags = { dailyPractice: { enabled: true, reminders: false } };
    const { container } = render(<PracticeReminderToggle />);
    expect(container).toBeEmptyDOMElement();
    expect(get).not.toHaveBeenCalled();
  });
  it("is a named switch reflecting the saved preference", async () => {
    get.mockResolvedValue({ enabled: false });
    render(<PracticeReminderToggle />);
    const sw = await screen.findByRole("switch", { name: "Daily practice reminders" });
    await waitFor(() => expect(sw).toHaveAttribute("aria-checked", "false"));
    expect(sw.className).toContain("min-h-[44px]");
  });
  it("calls the action on click", async () => {
    render(<PracticeReminderToggle />);
    const sw = await screen.findByRole("switch");
    await waitFor(() => expect(sw).not.toBeDisabled());
    fireEvent.click(sw);
    await waitFor(() => expect(set).toHaveBeenCalledWith(false));
    expect(sw).toHaveAttribute("aria-checked", "false");
  });
  it("rolls back and shows an error when saving fails", async () => {
    set.mockResolvedValue({ success: false });
    render(<PracticeReminderToggle />);
    const sw = await screen.findByRole("switch");
    await waitFor(() => expect(sw).not.toBeDisabled());
    fireEvent.click(sw);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(sw).toHaveAttribute("aria-checked", "true");
  });
});
