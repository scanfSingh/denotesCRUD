import { useEffect, useState } from "react";
import { render, screen, fireEvent, within } from "@testing-library/react";
import TopicNavigator from "@/app/topics/components/TopicNavigator";

const subjects = [
  { _id: "s1", title: "Math", description: "", color: "#123456" },
  { _id: "s2", title: "Art", description: "" },
];
const counts = { all: 5, bySubject: { s1: 3, s2: 0 }, unassigned: 2 };
const stats = { subjects: 2, topics: 5, root: 3, linked: 1 };

const mockMatchMedia = (matches: boolean) =>
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => ({ matches, media: query, addEventListener: jest.fn(), removeEventListener: jest.fn() }),
  });

function Harness(props: Partial<React.ComponentProps<typeof TopicNavigator>> & { startCollapsed?: boolean }) {
  const { startCollapsed = false, ...rest } = props;
  const [collapsed, setCollapsed] = useState(startCollapsed);
  const [active, setActive] = useState<string | null>(null);
  return (
    <TopicNavigator
      subjects={subjects}
      counts={counts}
      active={active}
      onSelect={setActive}
      stats={stats}
      collapsed={collapsed}
      onCollapsedChange={setCollapsed}
      {...rest}
    >
      <p>TREE</p>
    </TopicNavigator>
  );
}

describe("TopicNavigator shared option", () => {
  const options = () => within(screen.getByLabelText("Subject")).getAllByRole("option").map((o) => o.textContent);

  it("adds Shared with me (n) after Unassigned when sharedCount is given, without touching own counts", () => {
    render(<Harness sharedCount={3} />);
    expect(options()).toEqual(["All topics (5)", "Math (3)", "Art (0)", "Unassigned (2)", "Shared with me (3)"]);
    expect(screen.getByText("2 subjects · 5 topics · 3 root · 1 linked")).toBeInTheDocument();
  });

  it("omits the option when sharedCount is undefined", () => {
    render(<Harness />);
    expect(options().some((o) => /shared/i.test(o ?? ""))).toBe(false);
  });

  it("selecting it reports the shared filter and hides the subject options menu in Edit", () => {
    render(<Harness sharedCount={0} onAddSubject={jest.fn()} />);
    expect(screen.getByRole("button", { name: "Subject options" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "shared" } });
    expect(screen.getByLabelText("Subject")).toHaveValue("shared");
    expect(screen.queryByRole("button", { name: "Subject options" })).toBeNull();
  });
});

describe("TopicNavigator", () => {
  afterEach(() => {
    // @ts-expect-error restore the jsdom default (no matchMedia)
    delete window.matchMedia;
  });

  it("is a labelled complementary with a Subject select showing counts and Unassigned", () => {
    render(<Harness />);
    expect(screen.getByRole("complementary", { name: "Topic navigator" })).toBeInTheDocument();
    const select = screen.getByLabelText("Subject");
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "All topics (5)",
      "Math (3)",
      "Art (0)",
      "Unassigned (2)",
    ]);
    expect(screen.getByText("2 subjects · 5 topics · 3 root · 1 linked")).toBeInTheDocument();
    expect(screen.getByText("TREE")).toBeInTheDocument();
  });

  it("selecting maps '' to null, a subject id and unassigned", () => {
    const onSelect = jest.fn();
    render(<Harness onSelect={onSelect} active="s1" />);
    const select = screen.getByLabelText("Subject");
    expect(select).toHaveValue("s1");
    fireEvent.change(select, { target: { value: "" } });
    expect(onSelect).toHaveBeenLastCalledWith(null);
    fireEvent.change(select, { target: { value: "unassigned" } });
    expect(onSelect).toHaveBeenLastCalledWith("unassigned");
    fireEvent.change(select, { target: { value: "s2" } });
    expect(onSelect).toHaveBeenLastCalledWith("s2");
  });

  it("omits Unassigned when showUnassigned is false", () => {
    render(<Harness showUnassigned={false} />);
    expect(screen.queryByRole("option", { name: /Unassigned/ })).toBeNull();
  });

  it("has no Subject options menu without onAddSubject (Read mode)", () => {
    render(<Harness collapsible={false} ariaLabel="Topic list" />);
    expect(screen.getByRole("complementary", { name: "Topic list" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Subject options" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Collapse navigator" })).toBeNull();
  });

  describe("Subject options menu", () => {
    it("toggles aria-expanded and offers only Add Subject without a real subject", () => {
      render(<Harness onAddSubject={jest.fn()} onEditSubject={jest.fn()} onDeleteSubject={jest.fn()} />);
      const trigger = screen.getByRole("button", { name: "Subject options" });
      expect(trigger).toHaveAttribute("aria-haspopup", "menu");
      expect(trigger).toHaveAttribute("aria-expanded", "false");
      fireEvent.click(trigger);
      expect(trigger).toHaveAttribute("aria-expanded", "true");
      expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Add Subject"]);
    });

    it("adds Edit and Delete for a real subject and calls the callbacks with it", () => {
      const onAdd = jest.fn();
      const onEdit = jest.fn();
      const onDelete = jest.fn();
      render(<Harness active="s1" onAddSubject={onAdd} onEditSubject={onEdit} onDeleteSubject={onDelete} />);
      fireEvent.click(screen.getByRole("button", { name: "Subject options" }));
      expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Add Subject", "Edit subject", "Delete subject"]);
      fireEvent.click(screen.getByRole("menuitem", { name: "Edit subject" }));
      expect(onEdit).toHaveBeenCalledWith(subjects[0]);
      expect(screen.queryByRole("menu")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Subject options" }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Delete subject" }));
      expect(onDelete).toHaveBeenCalledWith("s1");
      fireEvent.click(screen.getByRole("button", { name: "Subject options" }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Add Subject" }));
      expect(onAdd).toHaveBeenCalled();
    });

    it("hides Edit/Delete for Unassigned", () => {
      render(<Harness active="unassigned" onAddSubject={jest.fn()} onEditSubject={jest.fn()} onDeleteSubject={jest.fn()} />);
      fireEvent.click(screen.getByRole("button", { name: "Subject options" }));
      expect(screen.getAllByRole("menuitem")).toHaveLength(1);
    });

    it("focuses the first item, moves with arrows, closes on Escape and refocuses the button", () => {
      render(<Harness active="s1" onAddSubject={jest.fn()} onEditSubject={jest.fn()} onDeleteSubject={jest.fn()} />);
      const trigger = screen.getByRole("button", { name: "Subject options" });
      fireEvent.click(trigger);
      const items = screen.getAllByRole("menuitem");
      expect(items[0]).toHaveFocus();
      fireEvent.keyDown(items[0], { key: "ArrowDown" });
      expect(items[1]).toHaveFocus();
      fireEvent.keyDown(items[1], { key: "ArrowUp" });
      expect(items[0]).toHaveFocus();
      fireEvent.keyDown(items[0], { key: "ArrowUp" });
      expect(items[2]).toHaveFocus();
      fireEvent.keyDown(items[2], { key: "Escape" });
      expect(screen.queryByRole("menu")).toBeNull();
      expect(trigger).toHaveFocus();
    });

    it("closes on an outside mousedown", () => {
      render(<Harness onAddSubject={jest.fn()} />);
      const trigger = screen.getByRole("button", { name: "Subject options" });
      fireEvent.click(trigger);
      fireEvent.mouseDown(document.body);
      expect(trigger).toHaveAttribute("aria-expanded", "false");
    });
  });

  describe("collapse", () => {
    it("collapses to a rail with Expand navigator focused and hides the tree", () => {
      render(<Harness />);
      const collapse = screen.getByRole("button", { name: "Collapse navigator" });
      expect(collapse).toHaveAttribute("aria-expanded", "true");
      fireEvent.click(collapse);
      expect(screen.queryByText("TREE")).toBeNull();
      const expand = screen.getByRole("button", { name: "Expand navigator" });
      expect(expand).toHaveAttribute("aria-expanded", "false");
      expect(expand).toHaveFocus();
      fireEvent.click(expand);
      expect(screen.getByText("TREE")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Collapse navigator" })).toHaveFocus();
    });

    it("starts collapsed when told to, without stealing focus on mount", () => {
      render(<Harness startCollapsed />);
      expect(screen.getByRole("button", { name: "Expand navigator" })).not.toHaveFocus();
      expect(screen.queryByText("TREE")).toBeNull();
    });

    it("does not steal focus when a saved collapsed preference is applied after mount", () => {
      function Restoring() {
        const [collapsed, setCollapsed] = useState(false);
        useEffect(() => {
          setCollapsed(true);
        }, []);
        return (
          <>
            <input aria-label="autofocus target" autoFocus />
            <TopicNavigator
              subjects={subjects}
              counts={counts}
              active={null}
              onSelect={() => {}}
              stats={stats}
              collapsed={collapsed}
              onCollapsedChange={setCollapsed}
            />
          </>
        );
      }
      render(<Restoring />);
      expect(screen.getByRole("button", { name: "Expand navigator" })).not.toHaveFocus();
      expect(screen.getByLabelText("autofocus target")).toHaveFocus();
    });

    it("has no collapse control on phone widths and ignores the collapsed flag", () => {
      mockMatchMedia(false);
      render(<Harness startCollapsed />);
      expect(screen.queryByRole("button", { name: /navigator/ })).toBeNull();
      expect(screen.getByText("TREE")).toBeInTheDocument();
    });
  });

  describe("tree disclosure and touch targets (Edit)", () => {
    it("shows the heading, Select all and a Hide/Show tree disclosure with aria-expanded", () => {
      const onClick = jest.fn();
      render(<Harness topicsHeading={{ count: 4 }} selectAll={{ label: "Select all", onClick, visible: true }} />);
      expect(screen.getByRole("heading", { name: "Topics · 4" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Select all" }));
      expect(onClick).toHaveBeenCalled();
      const toggle = screen.getByRole("button", { name: "Hide tree" });
      expect(toggle).toHaveAttribute("aria-expanded", "true");
      fireEvent.click(toggle);
      expect(screen.getByRole("button", { name: "Show tree" })).toHaveAttribute("aria-expanded", "false");
      expect(screen.getByText("TREE").parentElement!.className).toContain("hidden lg:block");
    });

    it("hides Select all when not visible", () => {
      render(<Harness topicsHeading={{ count: 0 }} selectAll={{ label: "Select all", onClick: jest.fn(), visible: false }} />);
      expect(screen.queryByRole("button", { name: "Select all" })).toBeNull();
    });

    it("every button has a 44px touch target class", () => {
      render(<Harness onAddSubject={jest.fn()} topicsHeading={{ count: 1 }} selectAll={{ label: "Select all", onClick: jest.fn(), visible: true }} />);
      screen.getAllByRole("button").forEach((b) => expect(b.className).toContain("min-h-11"));
    });
  });
});
