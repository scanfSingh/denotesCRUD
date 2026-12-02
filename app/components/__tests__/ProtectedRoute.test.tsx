import { render, screen } from "@testing-library/react";
import ProtectedRoute from "@/app/components/ProtectedRoute";

let mockStatus: "loading" | "authenticated" | "unauthenticated" = "loading";
const mockPush = jest.fn();
jest.mock("next-auth/react", () => ({
  useSession: () => ({ data: mockStatus === "authenticated" ? { user: {} } : null, status: mockStatus }),
}));
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: mockPush }) }));

beforeEach(() => mockPush.mockClear());

describe("ProtectedRoute", () => {
  it("shows the shared loader while loading", () => {
    mockStatus = "loading";
    render(<ProtectedRoute><p>secret</p></ProtectedRoute>);
    expect(screen.getByRole("status")).toHaveTextContent("Checking your session…");
    expect(screen.queryByText("secret")).toBeNull();
    expect(screen.queryByText("Loading...")).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("renders nothing and redirects to /login when unauthenticated", () => {
    mockStatus = "unauthenticated";
    const { container } = render(<ProtectedRoute><p>secret</p></ProtectedRoute>);
    expect(container).toBeEmptyDOMElement();
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith("/login");
  });

  it("renders children when authenticated", () => {
    mockStatus = "authenticated";
    render(<ProtectedRoute><p>secret</p></ProtectedRoute>);
    expect(screen.getByText("secret")).toBeInTheDocument();
    expect(screen.queryByRole("status")).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
  });
});
