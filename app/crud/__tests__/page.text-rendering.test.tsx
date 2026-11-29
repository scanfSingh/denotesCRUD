import { render, screen, waitFor } from "@testing-library/react";

const EVIL = "<img src=x onerror=alert(1)><script>alert(2)</script>";
const mockGetTasks = jest.fn();

jest.mock("../../actions", () => ({
  createTask: jest.fn(),
  getTasks: (...a: unknown[]) => mockGetTasks(...a),
  updateTask: jest.fn(),
  deleteTask: jest.fn(),
  toggleTask: jest.fn(),
  getFriendsForSharing: jest.fn().mockResolvedValue([]),
}));
jest.mock("../../components/ProtectedRoute", () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
jest.mock("../../components/Navigation", () => ({ __esModule: true, default: () => null }));

import CrudPage from "../page";

it("renders task title and description as literal text, never as markup", async () => {
  mockGetTasks.mockResolvedValue([
    { _id: "t1", title: `Title ${EVIL}`, description: `Desc ${EVIL}`, completed: false, createdAt: new Date(), updatedAt: new Date() },
  ]);
  const { container } = render(<CrudPage />);
  await waitFor(() => expect(screen.getByText(`Desc ${EVIL}`)).toBeInTheDocument());
  expect(screen.getByText(`Title ${EVIL}`)).toBeInTheDocument();
  expect(container.querySelector("img, script, [onerror]")).toBeNull();
});
