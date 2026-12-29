import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

const mockCreateNote = jest.fn();
const mockUpdateNote = jest.fn();
const mockGetNotes = jest.fn();
jest.mock("../../actions", () => ({
  createNote: (...a: unknown[]) => mockCreateNote(...a),
  getNotes: () => mockGetNotes(),
  updateNote: (...a: unknown[]) => mockUpdateNote(...a),
  deleteNote: jest.fn(),
  getTopics: jest.fn().mockResolvedValue([]),
}));
jest.mock("../../components/ProtectedRoute", () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
jest.mock("../../components/Navigation", () => ({ __esModule: true, default: () => null }));
let mockOnTranscription: ((t: string) => Promise<void>) | undefined;
jest.mock("../../components/AudioRecorder", () => ({
  __esModule: true,
  default: (props: { onTranscriptionComplete: (t: string) => Promise<void> }) => {
    mockOnTranscription = props.onTranscriptionComplete;
    return null;
  },
}));
jest.mock("../../components/FeatureFlagsProvider", () => ({
  useFeatureFlags: () => ({
    ui: { apiStatusIndicator: false },
    audioNotes: { topicLinking: false, aiProcessing: true, liveTranscriptionPreview: false },
    notes: { summaries: true },
  }),
}));

import AudioNotesPage from "../page";

const TOO_LARGE = "Note is too large";
const res = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {});
  mockGetNotes.mockResolvedValue([]);
  mockUpdateNote.mockResolvedValue({ success: true });
  mockCreateNote.mockResolvedValue({ success: true });
});

async function openEdit(content: string, summary = "") {
  mockGetNotes.mockResolvedValue([{ _id: "n1", title: "My note", content, summary }]);
  render(<AudioNotesPage />);
  fireEvent.click(await screen.findByText("Edit"));
}
const contentBox = () => document.getElementById("content") as HTMLTextAreaElement;
const submit = async () => {
  await act(async () => {
    fireEvent.click(screen.getByText("Update Note"));
  });
};

describe("editing a note that is too large", () => {
  it.each([
    ["one large field", "a".repeat(1_100_000), ""],
    ["two fields each under the per-field limit", "a".repeat(600_000), "b".repeat(600_000)],
  ])("shows the message and keeps the form (%s)", async (_n, content, summary) => {
    await openEdit(content, summary);
    await submit();
    expect(screen.getByText(TOO_LARGE)).toBeInTheDocument();
    expect(mockUpdateNote).not.toHaveBeenCalled();
    expect(contentBox().value).toBe(content);

    fireEvent.change(contentBox(), { target: { value: "short" } });
    await submit();
    expect(mockUpdateNote).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(TOO_LARGE)).toBeNull();
  });

  it("shows a failure and keeps the form open when updateNote throws", async () => {
    mockUpdateNote.mockRejectedValue(new Error("413"));
    await openEdit("body");
    await submit();
    expect(screen.getByText("Failed to update note")).toBeInTheDocument();
    expect(contentBox().value).toBe("body");
  });
});

describe("saving a transcription", () => {
  const record = async (transcription: string) => {
    global.fetch = jest.fn().mockResolvedValue(res(429, { error: "AI limit reached" })) as unknown as typeof fetch;
    render(<AudioNotesPage />);
    await waitFor(() => expect(mockOnTranscription).toBeDefined());
    await act(async () => {
      await mockOnTranscription!(transcription);
    });
  };

  it("rejects one that is too large, ahead of an AI limit message", async () => {
    await record("word ".repeat(120_000));
    expect(screen.getByText(TOO_LARGE)).toBeInTheDocument();
    expect(screen.queryByText("AI limit reached")).toBeNull();
    expect(screen.queryByText("Saving your note...")).toBeNull();
    expect(mockCreateNote).not.toHaveBeenCalled();
  });

  it("saves a short one untruncated", async () => {
    const transcription = "one two three four five six seven eight";
    await record(transcription);
    const sent = mockCreateNote.mock.calls[0][0] as FormData;
    expect(sent.get("transcription")).toBe(transcription);
    expect(sent.get("content")).toBe(transcription);
  });
});
