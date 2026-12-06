import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/TerminalView", () => ({
  default: ({
    id,
    active,
    onExit,
  }: {
    id: number;
    active: boolean;
    onExit: () => void;
  }) => (
    <button data-testid={`term-${id}`} data-active={active} onClick={onExit} />
  ),
}));

import PaneTree from "@/components/PaneTree";
import type { PaneNode } from "@/layout";

const tree: PaneNode = {
  kind: "split",
  direction: "row",
  first: { kind: "leaf", id: 2 },
  second: {
    kind: "split",
    direction: "column",
    first: { kind: "leaf", id: 3 },
    second: { kind: "leaf", id: 4 },
  },
};

describe("PaneTree", () => {
  it("枝を入れ子にして、葉に端末を置く", () => {
    const { container } = render(
      <PaneTree
        node={tree}
        activePane={3}
        onFocus={vi.fn()}
        onExit={vi.fn()}
      />,
    );
    expect(
      container.querySelector(".split-row > .split-column"),
    ).not.toBeNull();
    expect(container.querySelectorAll(".pane")).toHaveLength(3);
  });

  it("選んでいる画面だけを active にする", () => {
    render(
      <PaneTree
        node={tree}
        activePane={3}
        onFocus={vi.fn()}
        onExit={vi.fn()}
      />,
    );
    expect(screen.getByTestId("term-3")).toHaveAttribute("data-active", "true");
    expect(screen.getByTestId("term-2")).toHaveAttribute(
      "data-active",
      "false",
    );
  });

  it("見えていないタブ (activePane が null) では、どれも active にしない", () => {
    const { container } = render(
      <PaneTree
        node={tree}
        activePane={null}
        onFocus={vi.fn()}
        onExit={vi.fn()}
      />,
    );
    expect(container.querySelector(".pane-active")).toBeNull();
  });

  it("画面を押すと onFocus、終了すると onExit を、画面の ID で呼ぶ", () => {
    const onFocus = vi.fn();
    const onExit = vi.fn();
    const { container } = render(
      <PaneTree node={tree} activePane={2} onFocus={onFocus} onExit={onExit} />,
    );
    fireEvent.mouseDown(container.querySelectorAll(".pane")[2]);
    expect(onFocus).toHaveBeenCalledWith(4);
    fireEvent.click(screen.getByTestId("term-3"));
    expect(onExit).toHaveBeenCalledWith(3);
  });
});
