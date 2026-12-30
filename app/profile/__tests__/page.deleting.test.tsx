import { act, render, screen } from "@testing-library/react";

let mockStatus = "authenticated";
const mockPush = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("next-auth/react", () => ({ useSession: () => ({ data: null, status: mockStatus }) }));
jest.mock("../../actions", () => ({
  getUserProfile: jest.fn().mockResolvedValue({ name: "Me", email: "me@example.com" }),
  updateUserProfile: jest.fn(),
}));
jest.mock("../../components/Navigation", () => ({ __esModule: true, default: () => null }));
jest.mock("../CvSection", () => ({ __esModule: true, default: () => null }));
jest.mock("../DownloadDataSection", () => ({ __esModule: true, default: () => null }));
jest.mock("../PracticeReminderToggle", () => ({ __esModule: true, default: () => null }));
let mockBusy: (busy: boolean) => void;
jest.mock("../DeleteAccountSection", () => ({
  __esModule: true,
  default: ({ onBusyChange }: { onBusyChange: (busy: boolean) => void }) => {
    mockBusy = onBusyChange;
    return <p>delete section</p>;
  },
}));

import ProfilePage from "../page";

it("does not redirect to sign-in while a deletion request is out", async () => {
  const { rerender } = render(<ProfilePage />);
  expect(await screen.findByText("delete section")).toBeInTheDocument();
  act(() => mockBusy(true));
  mockStatus = "unauthenticated";
  rerender(<ProfilePage />);
  expect(mockPush).not.toHaveBeenCalled();
  act(() => mockBusy(false));
  expect(mockPush).toHaveBeenCalledWith("/login");
});
