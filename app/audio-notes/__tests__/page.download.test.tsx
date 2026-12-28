import { render, screen, fireEvent, waitFor } from "@testing-library/react";

let mockDownloads = true;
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
  useFeatureFlags: () => ({ ui: {}, audioNotes: {}, notes: {}, downloads: { enabled: mockDownloads } }),
}));

import AudioNotesPage from "../page";

beforeEach(() => {
  mockDownloads = true;
  global.fetch = jest.fn().mockResolvedValue({ ok: false, json: async () => ({ error: "nope" }) });
});

it("offers downloads in the header, the row and the detail panel", async () => {
  render(<AudioNotesPage />);
  const row = await screen.findByRole("button", { name: "Download" });
  expect(screen.getByRole("button", { name: "Download all notes (.zip)" })).toBeInTheDocument();

  fireEvent.click(row);
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith("/api/export/notes/n1"));
  // The row click (which opens the detail panel) was not triggered.
  expect(screen.queryByText("Note Details")).toBeNull();

  fireEvent.click(screen.getByText("Caching"));
  expect(screen.getByRole("button", { name: "Download .md" })).toBeInTheDocument();
});

it("offers none while the flag is off", async () => {
  mockDownloads = false;
  render(<AudioNotesPage />);
  await screen.findByText("Caching");
  expect(screen.queryByRole("button", { name: /download/i })).toBeNull();
});
