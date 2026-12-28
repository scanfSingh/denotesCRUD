import { render, screen, fireEvent, waitFor } from "@testing-library/react";

jest.mock("../../actions", () => ({
  createNote: jest.fn(),
  getNotes: jest.fn().mockResolvedValue([{ _id: "n1", title: "Caching", content: "body" }]),
  updateNote: jest.fn(),
  deleteNote: jest.fn(),
  getTopics: jest.fn().mockResolvedValue([]),
}));
jest.mock("../../components/ProtectedRoute", () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
jest.mock("../../components/Navigation", () => ({ __esModule: true, default: () => null }));
jest.mock("../../components/AudioRecorder", () => ({ __esModule: true, default: () => null }));
jest.mock("../../components/FeatureFlagsProvider", () => ({
  useFeatureFlags: () => ({ ui: {}, audioNotes: {}, notes: {} }),
}));

import AudioNotesPage from "../page";

beforeEach(() => {
  global.fetch = jest.fn().mockResolvedValue({ ok: false, json: async () => ({ error: "nope" }) });
});

it("offers downloads in the header, the row and the detail panel", async () => {
  render(<AudioNotesPage />);
  const row = await screen.findByRole("button", { name: "Download .md" });
  expect(screen.getByRole("button", { name: "Download all notes (.zip)" })).toBeInTheDocument();

  fireEvent.click(row);
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith("/api/export/notes/n1"));
  // The row click (which opens the detail panel) was not triggered.
  expect(screen.queryByText("Note Details")).toBeNull();

  fireEvent.click(screen.getByText("Caching"));
  expect(screen.getAllByRole("button", { name: "Download .md" })).toHaveLength(2);
});

it("links the PDF view in the row and detail panel without opening the note", async () => {
  render(<AudioNotesPage />);
  const link = await screen.findByRole("link", { name: "Download PDF" });
  expect(link).toHaveAttribute("href", "/reports/note/n1");
  expect(link).toHaveAttribute("target", "_blank");
  fireEvent.click(link);
  expect(screen.queryByText("Note Details")).toBeNull();

  fireEvent.click(screen.getByText("Caching"));
  const links = screen.getAllByRole("link", { name: "Download PDF" });
  expect(links).toHaveLength(2);
  links.forEach((a) => expect(a).toHaveAttribute("href", "/reports/note/n1"));
  // No combined PDF of all notes: only the ZIP.
  expect(screen.queryByRole("link", { name: /all notes/i })).toBeNull();
});
