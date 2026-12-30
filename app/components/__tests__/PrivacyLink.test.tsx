import { render, screen } from "@testing-library/react";
import PrivacyLink, { PrivacyLinkProvider } from "../PrivacyLink";

const show = (published: boolean, variant: "footer" | "form") =>
  render(
    <PrivacyLinkProvider published={published}>
      <PrivacyLink variant={variant} />
    </PrivacyLinkProvider>
  );

it("renders nothing while the page is not published, and without a provider", () => {
  expect(show(false, "footer").container).toBeEmptyDOMElement();
  expect(render(<PrivacyLink variant="form" />).container).toBeEmptyDOMElement();
});

it("links from a footer in the same tab", () => {
  show(true, "footer");
  const link = screen.getByRole("link", { name: "Privacy" });
  expect(link).toHaveAttribute("href", "/privacy");
  expect(link).not.toHaveAttribute("target");
});

it("links from a form in a new tab and says so", () => {
  show(true, "form");
  const link = screen.getByRole("link", { name: "How denotes handles your data (opens in a new tab)" });
  expect(link).toHaveAttribute("target", "_blank");
});
