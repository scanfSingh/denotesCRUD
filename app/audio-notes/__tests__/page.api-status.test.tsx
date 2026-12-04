import { render, screen, waitFor } from "@testing-library/react";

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
    ui: { apiStatusIndicator: true },
    audioNotes: { topicLinking: false, aiProcessing: true, liveTranscriptionPreview: false },
    notes: { summaries: true },
  }),
}));

import { act } from "@testing-library/react";
import AudioNotesPage from "../page";

const LIMIT = "You've reached today's limit for audio notes AI. It resets at 00:00 UTC.";
const res = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "warn").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
});

describe("audio status indicator", () => {
  it("is hidden with no error banner when the test endpoint returns 403", async () => {
    global.fetch = jest.fn().mockResolvedValue(res(403, { error: "Forbidden" })) as unknown as typeof fetch;
    render(<AudioNotesPage />);
    await waitFor(() => expect(global.fetch).toHaveBeenCalledWith("/api/audio/test"));
    await act(async () => {});
    expect(screen.queryByText(/Check Config/)).toBeNull();
    expect(screen.queryByText(/Ready/)).toBeNull();
    expect(screen.queryByText(/MongoDB connection is not configured/)).toBeNull();
  });

  it("shows Ready for an admin", async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValue(res(200, { ready: true, checks: { mongodbUri: true, openaiKey: true } })) as unknown as typeof fetch;
    render(<AudioNotesPage />);
    expect(await screen.findByText(/Ready/)).toBeInTheDocument();
  });
});

describe("AI limit on process", () => {
  it("still saves the basic note and shows the limit message", async () => {
    global.fetch = jest.fn().mockImplementation((url: string) =>
      url === "/api/audio/test"
        ? Promise.resolve(res(403, {}))
        : Promise.resolve(res(429, { error: LIMIT, code: "AI_LIMIT_REACHED", feature: "audio" }))
    ) as unknown as typeof fetch;
    mockCreateNote.mockResolvedValue({ success: true });
    render(<AudioNotesPage />);
    await waitFor(() => expect(mockOnTranscription).toBeDefined());
    await act(async () => {
      await mockOnTranscription!("hello there world");
    });
    expect(mockCreateNote).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(LIMIT)).toBeInTheDocument();
  });
});

describe("AI budget on process", () => {
  const BUDGET = "AI features are paused for the rest of the month. Please try again after 1 January.";

  it("still saves the basic note and shows the budget message on a 503 AI_BUDGET_REACHED", async () => {
    global.fetch = jest.fn().mockImplementation((url: string) =>
      url === "/api/audio/test"
        ? Promise.resolve(res(403, {}))
        : Promise.resolve(res(503, { error: BUDGET, code: "AI_BUDGET_REACHED" }))
    ) as unknown as typeof fetch;
    mockCreateNote.mockResolvedValue({ success: true });
    render(<AudioNotesPage />);
    await waitFor(() => expect(mockOnTranscription).toBeDefined());
    await act(async () => {
      await mockOnTranscription!("hello there world");
    });
    expect(mockCreateNote).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(BUDGET)).toBeInTheDocument();
  });

  it("does not show a message for an unrelated 503", async () => {
    global.fetch = jest.fn().mockImplementation((url: string) =>
      url === "/api/audio/test" ? Promise.resolve(res(403, {})) : Promise.resolve(res(503, { error: "down" }))
    ) as unknown as typeof fetch;
    mockCreateNote.mockResolvedValue({ success: true });
    render(<AudioNotesPage />);
    await waitFor(() => expect(mockOnTranscription).toBeDefined());
    await act(async () => {
      await mockOnTranscription!("hello there world");
    });
    expect(mockCreateNote).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("down")).toBeNull();
  });
});
