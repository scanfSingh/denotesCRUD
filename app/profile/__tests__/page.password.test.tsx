import { act, fireEvent, render, screen } from "@testing-library/react";

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("next-auth/react", () => ({ useSession: () => ({ data: null, status: "authenticated" }) }));
const mockGetProfile = jest.fn();
const mockUpdate = jest.fn();
jest.mock("../../actions", () => ({
  getUserProfile: () => mockGetProfile(),
  updateUserProfile: (...a: unknown[]) => mockUpdate(...a),
}));
jest.mock("../../components/Navigation", () => ({ __esModule: true, default: () => null }));
jest.mock("../CvSection", () => ({ __esModule: true, default: () => null }));
jest.mock("../PracticeReminderToggle", () => ({ __esModule: true, default: () => null }));
jest.mock("../DownloadDataSection", () => ({ __esModule: true, default: () => null }));
jest.mock("../DeleteAccountSection", () => ({ __esModule: true, default: () => null }));

import ProfilePage from "../page";

const fill = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function changePassword(confirm = "Newpass12") {
  render(<ProfilePage />);
  fireEvent.click(await screen.findByRole("button", { name: "Change Password" }));
  fill(/Current Password/, "Oldpass12");
  fill(/^New Password/, "Newpass12");
  fill(/Confirm New Password/, confirm);
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Update Password" }));
  });
}

function expectFormKept() {
  expect(screen.getByLabelText(/Current Password/)).toHaveValue("Oldpass12");
  expect(screen.getByLabelText(/^New Password/)).toHaveValue("Newpass12");
  expect(screen.getByRole("button", { name: "Update Password" })).toBeEnabled();
}

beforeEach(() => {
  jest.clearAllMocks();
  mockGetProfile.mockResolvedValue({ name: "Ana", email: "a@b.co", createdAt: null });
});

it.each([
  [
    "limited",
    "Too many attempts. Wait 15 minutes or reset your password. Nothing was changed.",
    "reset your password",
  ],
  [
    "no-password",
    "This account has no password yet. To add one, ask for a reset link.",
    "ask for a reset link",
  ],
])("AC-1.8 %s: focuses the text with its reset link and keeps the form", async (code, text, link) => {
  mockUpdate.mockResolvedValue({ success: false, error: text, code });
  await changePassword();
  expect(document.activeElement?.textContent).toBe(text);
  const resetLink = screen.getByRole("link", { name: link });
  expect(document.activeElement).toContainElement(resetLink);
  expect(resetLink).toHaveAttribute("href", "/forgot-password");
  expectFormKept();
});

it("AC-1.8 other errors are shown as sent, with focus and no link", async () => {
  mockUpdate.mockResolvedValue({ success: false, error: "Current password is incorrect" });
  await changePassword();
  expect(document.activeElement?.textContent).toBe("Current password is incorrect");
  expect(screen.queryByRole("link")).toBeNull();
  expectFormKept();
});

it("AC-1.8 focuses the mismatch text without asking the server", async () => {
  await changePassword("Different1");
  expect(document.activeElement?.textContent).toBe("New passwords do not match");
  expect(mockUpdate).not.toHaveBeenCalled();
});

it("AC-1.8 server not reached: says so and can be submitted again", async () => {
  mockUpdate.mockRejectedValue(new Error("offline"));
  await changePassword();
  expect(document.activeElement?.textContent).toBe(
    "Couldn't reach the server. Check your connection and try again."
  );
  expectFormKept();
});

it("reports success and closes the form also when the refresh fails", async () => {
  mockUpdate.mockResolvedValue({ success: true });
  mockGetProfile.mockResolvedValueOnce({ name: "Ana", email: "a@b.co", createdAt: null });
  mockGetProfile.mockRejectedValue(new Error("offline"));
  await changePassword();
  expect(document.activeElement?.textContent).toBe("Profile updated successfully!");
  expect(screen.getByRole("button", { name: "Change Password" })).toBeInTheDocument();
});
