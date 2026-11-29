import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

const SENT = "sentinel.user@secret-corp.com";
const MASKED = "s***@s***.com";

const mockGetFamilies = jest.fn();
const mockSearch = jest.fn();
jest.mock("../../actions", () => ({
  getFamilies: (...a: unknown[]) => mockGetFamilies(...a),
  createFamily: jest.fn(),
  addMemberToFamily: jest.fn(),
  removeMemberFromFamily: jest.fn(),
  searchUsers: (...a: unknown[]) => mockSearch(...a),
}));
jest.mock("../../components/ProtectedRoute", () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
jest.mock("../../components/Navigation", () => ({ __esModule: true, default: () => null }));

import FamiliesPage from "../page";

it("member and search rows show masked emails only", async () => {
  jest.useFakeTimers();
  try {
    mockGetFamilies.mockResolvedValue([
      { _id: "fam1", name: "Fam", createdBy: "me", members: [{ userId: "u1", name: "Alice", maskedEmail: MASKED }] },
    ]);
    mockSearch.mockResolvedValue([{ _id: "u2", name: "Bob", maskedEmail: "b***@gmail.com" }]);
    const { container } = render(<FamiliesPage />);
    await act(async () => {
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByText("Alice")).toBeInTheDocument());
    expect(screen.getByText(/s\*\*\*@s\*\*\*\.com/)).toBeInTheDocument();

    fireEvent.click(screen.getByText(/\+ Add member/));
    fireEvent.change(screen.getByPlaceholderText("Search by name or exact email (min 2 chars)..."), {
      target: { value: "bo" },
    });
    await act(async () => {
      jest.advanceTimersByTime(400);
    });
    await waitFor(() => expect(screen.getByText("Bob")).toBeInTheDocument());
    expect(screen.getByText(/b\*\*\*@gmail\.com/)).toBeInTheDocument();
    expect(container.innerHTML).not.toContain(SENT);
  } finally {
    jest.useRealTimers();
  }
});
