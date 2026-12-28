import { render, screen, fireEvent, waitFor } from "@testing-library/react";

import DownloadButton from "@/app/components/DownloadButton";
import ReportLink from "@/app/components/ReportLink";

const fetchMock = jest.fn();
let saved: string[] = [];

beforeEach(() => {
  saved = [];
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
  URL.createObjectURL = jest.fn(() => "blob:x");
  URL.revokeObjectURL = jest.fn();
  jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    saved.push(this.download);
  });
});
afterEach(() => jest.restoreAllMocks());

const click = () => fireEvent.click(screen.getByRole("button", { name: "Download" }));

it("saves the file under the server's name without triggering the row", async () => {
  fetchMock.mockResolvedValue({
    ok: true,
    headers: { get: () => `attachment; filename="a.md"; filename*=UTF-8''M%C3%A9mo.md` },
    blob: async () => new Blob(["x"]),
  });
  const onRow = jest.fn();
  render(
    <div onClick={onRow}>
      <DownloadButton url="/api/export/notes/1" />
    </div>
  );
  click();
  await waitFor(() => expect(saved).toEqual(["Mémo.md"]));
  expect(fetchMock).toHaveBeenCalledWith("/api/export/notes/1");
  expect(onRow).not.toHaveBeenCalled();
});

it.each([
  ["the server's message", async () => ({ ok: false, json: async () => ({ error: "Limit reached" }) }), "Limit reached"],
  [
    "a broken stream",
    async () => ({
      ok: true,
      blob: async () => {
        throw new Error("cut");
      },
    }),
    "The download failed. Please try again.",
  ],
])("shows %s and saves nothing", async (_name, response, message) => {
  fetchMock.mockImplementation(response);
  render(<DownloadButton url="/u" />);
  click();
  expect(await screen.findByRole("alert")).toHaveTextContent(message);
  expect(saved).toEqual([]);
});

it("renders the report link with no flag set up", () => {
  render(<ReportLink href="/reports/learning-plan" />);
  expect(screen.getByRole("link", { name: "Download PDF" })).toHaveAttribute("href", "/reports/learning-plan");
});
