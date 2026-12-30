import { act, render, screen, waitFor } from "@testing-library/react";

const mockCreateNote = jest.fn();
jest.mock("../../actions", () => ({
  createNote: (...a: unknown[]) => mockCreateNote(...a),
  getNotes: jest.fn().mockResolvedValue([]),
  updateNote: jest.fn(),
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

import { MAX_PROCESS_CHARS } from "@/lib/audio/limits";
import { TRANSCRIPT_TOO_LONG } from "@/lib/ai/messages";
import AudioNotesPage from "../page";

const SAVED_AS_BASIC =
  "This recording is too long for AI notes, so we saved the full transcript as a basic note.";
const transcription = "word ".repeat(MAX_PROCESS_CHARS / 5 + 1).trim();
const reply = (status: number, body: unknown) => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: status < 300,
    status,
    json: async () => body,
  }) as unknown as typeof fetch;
};
const status = () => screen.getByRole("status");

beforeEach(() => {
  jest.clearAllMocks();
  mockCreateNote.mockResolvedValue({ success: true });
  reply(413, { error: TRANSCRIPT_TOO_LONG });
});

async function record() {
  render(<AudioNotesPage />);
  await waitFor(() => expect(mockOnTranscription).toBeDefined());
  // Mounted before there is a message, so the message is announced.
  expect(status()).toBeEmptyDOMElement();
  await act(() => mockOnTranscription!(transcription));
}

it("saves the full transcript and shows the message instead of the green box", async () => {
  await record();
  const sent = mockCreateNote.mock.calls[0][0] as FormData;
  expect(sent.get("content")).toBe(transcription);
  expect(sent.get("transcription")).toBe(transcription);
  expect(status()).toHaveTextContent(new RegExp(`^${SAVED_AS_BASIC.replace(/\./g, "\\.")}$`));
  expect(screen.getByText(SAVED_AS_BASIC)).toHaveClass("bg-yellow-100");
});

it("shows only the error when saving fails", async () => {
  mockCreateNote.mockResolvedValue({ success: false, error: "Failed to create note" });
  await record();
  expect(status()).toHaveTextContent(/^Failed to create note$/);
});

it("replaces the message after the next, shorter recording", async () => {
  await record();
  reply(200, { note: { title: "Short", content: "Short text", summary: "" } });
  await act(() => mockOnTranscription!("short text"));
  expect(status()).toHaveTextContent(/^Note saved successfully!$/);
  expect(screen.getByText("Note saved successfully!")).toHaveClass("bg-green-100");
});
