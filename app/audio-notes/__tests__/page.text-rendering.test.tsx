import { render, screen, waitFor } from "@testing-library/react";

const EVIL = "<img src=x onerror=alert(1)><script>alert(2)</script>";
const mockGetNotes = jest.fn();

jest.mock("../../actions", () => ({
  createNote: jest.fn(),
  getNotes: (...a: unknown[]) => mockGetNotes(...a),
  updateNote: jest.fn(),
  deleteNote: jest.fn(),
  getTopics: jest.fn().mockResolvedValue([]),
}));
jest.mock("../../components/ProtectedRoute", () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
jest.mock("../../components/Navigation", () => ({ __esModule: true, default: () => null }));
jest.mock("../../components/AudioRecorder", () => ({ __esModule: true, default: () => null }));
jest.mock("../../components/FeatureFlagsProvider", () => ({
  useFeatureFlags: () => ({
    ui: { apiStatusIndicator: false },
    audioNotes: { topicLinking: false, aiProcessing: false, liveTranscriptionPreview: false },
    notes: { summaries: true },
  }),
}));

import AudioNotesPage from "../page";

it("renders note title, content and summary as literal text, never as markup", async () => {
  mockGetNotes.mockResolvedValue([
    { _id: "n1", title: `T ${EVIL}`, content: `C ${EVIL}`, summary: `S ${EVIL}`, createdAt: new Date(), updatedAt: new Date() },
  ]);
  const { container } = render(<AudioNotesPage />);
  await waitFor(() => expect(screen.getByText(`C ${EVIL}`)).toBeInTheDocument());
  expect(screen.getByText(`S ${EVIL}`)).toBeInTheDocument();
  expect(container.querySelector("img, script, [onerror]")).toBeNull();
});
