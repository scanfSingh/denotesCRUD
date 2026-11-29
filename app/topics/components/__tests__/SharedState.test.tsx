import { render, screen, fireEvent } from "@testing-library/react";
import { SharedEmpty, SharedError, SharedLoading } from "@/app/topics/components/SharedState";

describe("SharedState", () => {
  it("loading is announced as a status", () => {
    render(<SharedLoading />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading shared topics");
  });

  it("error is an alert with a Retry button", () => {
    const onRetry = jest.fn();
    render(<SharedError onRetry={onRetry} />);
    expect(screen.getByRole("alert")).toHaveTextContent(/could not load shared topics/i);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("empty explains sharing and links to /friends", () => {
    render(<SharedEmpty />);
    expect(screen.getByText(/nothing has been shared with you yet/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /friends/i })).toHaveAttribute("href", "/friends");
  });

  it("empty main variant renders the same content", () => {
    render(<SharedEmpty variant="main" />);
    expect(screen.getByRole("link", { name: /friends/i })).toHaveAttribute("href", "/friends");
  });
});
