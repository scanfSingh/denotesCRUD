import { render, screen, waitFor } from "@testing-library/react";

const SENT = "sentinel.user@secret-corp.com";
const mockGetFriends = jest.fn();
jest.mock("../../actions", () => ({
  getFriendsForSharing: (...a: unknown[]) => mockGetFriends(...a),
  shareTopics: jest.fn(),
}));
jest.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { id: "me" } } }) }));

import ShareTopicsModal from "../ShareTopicsModal";

it("shows name and masked email for friends, never the full email", async () => {
  mockGetFriends.mockResolvedValue([{ _id: "u1", name: "Alice", maskedEmail: "s***@s***.com" }]);
  const { container } = render(
    <ShareTopicsModal isOpen onClose={jest.fn()} selectedTopicIds={["t1"]} onSuccess={jest.fn()} />
  );
  await waitFor(() => expect(screen.getByText("Alice")).toBeInTheDocument());
  expect(screen.getByText(/s\*\*\*@s\*\*\*\.com/)).toBeInTheDocument();
  expect(container.innerHTML).not.toContain(SENT);
  expect(container.innerHTML).not.toContain("sentinel.user");
});
