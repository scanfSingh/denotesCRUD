import { render } from "@testing-library/react";
import SiteAnalytics from "../SiteAnalytics";

const Analytics = jest.fn((_props: unknown) => null);
jest.mock("@vercel/analytics/react", () => ({ Analytics: (props: unknown) => Analytics(props) }));

type Send = (event: { type: string; url: string }) => unknown;

it("AC-4.1, 4.2 every event passes through the address rules", () => {
  render(<SiteAnalytics />);
  const { beforeSend } = Analytics.mock.calls[0][0] as { beforeSend: Send };
  const send = (url: string) => beforeSend({ type: "pageview", url });
  expect(send("https://d.example/verify-email?token=abc")).toEqual({ type: "pageview", url: "https://d.example/verify-email" });
  expect(send("https://d.example/topics?mode=view")).toEqual({ type: "pageview", url: "https://d.example/topics?mode=view" });
  expect(send("nothing")).toBeNull();
});
