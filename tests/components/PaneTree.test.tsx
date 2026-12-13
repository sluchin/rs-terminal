import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/TerminalView", () => ({
  default: ({
    id,
    active,
    onExit,
    onTitle,
  }: {
    id: number;
    active: boolean;
    onExit: () => void;
    onTitle: (title: string) => void;
  }) => (
    <button
      data-testid={`term-${id}`}
      data-active={active}
      onClick={onExit}
      onDoubleClick={() => onTitle(`title-${id}`)}
    />
  ),
}));

import PaneTree from "@/components/PaneTree";
import type { PaneNode } from "@/layout";

const tree: PaneNode = {
  kind: "split",
  direction: "row",
  ratio: 0.25,
  first: { kind: "leaf", id: 2 },
  second: {
    kind: "split",
    direction: "column",
    ratio: 0.5,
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
        onTitle={vi.fn()}
        onResize={vi.fn()}
      />,
    );
    expect(
      container.querySelector(".split-row > .split-child > .split-column"),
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
        onTitle={vi.fn()}
        onResize={vi.fn()}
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
        onTitle={vi.fn()}
        onResize={vi.fn()}
      />,
    );
    expect(container.querySelector(".pane-active")).toBeNull();
  });

  it("端末のタイトルが変わると、onTitle を、画面の ID とタイトルで呼ぶ", () => {
    const onTitle = vi.fn();
    render(
      <PaneTree
        node={tree}
        activePane={3}
        onFocus={vi.fn()}
        onExit={vi.fn()}
        onTitle={onTitle}
        onResize={vi.fn()}
      />,
    );
    fireEvent.doubleClick(screen.getByTestId("term-4"));
    expect(onTitle).toHaveBeenCalledWith(4, "title-4");
  });

  it("画面を押すと onFocus、終了すると onExit を、画面の ID で呼ぶ", () => {
    const onFocus = vi.fn();
    const onExit = vi.fn();
    const { container } = render(
      <PaneTree
        node={tree}
        activePane={2}
        onFocus={onFocus}
        onExit={onExit}
        onTitle={vi.fn()}
        onResize={vi.fn()}
      />,
    );
    fireEvent.mouseDown(container.querySelectorAll(".pane")[2]);
    expect(onFocus).toHaveBeenCalledWith(4);
    fireEvent.click(screen.getByTestId("term-3"));
    expect(onExit).toHaveBeenCalledWith(3);
  });

  it("割合を、子の大きさに反映する", () => {
    const { container } = render(
      <PaneTree
        node={tree}
        activePane={2}
        onFocus={vi.fn()}
        onExit={vi.fn()}
        onTitle={vi.fn()}
        onResize={vi.fn()}
      />,
    );
    const [first, second] = container.querySelectorAll(
      ".split-row > .split-child",
    );
    expect(first).toHaveStyle({ flex: "0.25 1 0" });
    expect(second).toHaveStyle({ flex: "0.75 1 0" });
  });

  it("境界を、向きに合わせて示す", () => {
    const { container } = render(
      <PaneTree
        node={tree}
        activePane={2}
        onFocus={vi.fn()}
        onExit={vi.fn()}
        onTitle={vi.fn()}
        onResize={vi.fn()}
      />,
    );
    const separators = container.querySelectorAll("[role=separator]");
    expect(separators[0]).toHaveAttribute("aria-orientation", "vertical");
    expect(separators[1]).toHaveAttribute("aria-orientation", "horizontal");
  });

  describe("境界のドラッグ", () => {
    const rect = { left: 100, top: 50, width: 400, height: 200 };

    const setup = () => {
      const onResize = vi.fn();
      const { container } = render(
        <PaneTree
          node={tree}
          activePane={2}
          onFocus={vi.fn()}
          onExit={vi.fn()}
          onTitle={vi.fn()}
          onResize={onResize}
        />,
      );
      const splits = container.querySelectorAll(".split");
      splits.forEach((el) =>
        vi.spyOn(el, "getBoundingClientRect").mockReturnValue(rect as DOMRect),
      );
      return {
        onResize,
        separators: container.querySelectorAll("[role=separator]"),
      };
    };

    it("左右の分割は、横の位置から割合を決める", () => {
      const { onResize, separators } = setup();
      fireEvent.mouseDown(separators[0]);
      fireEvent.mouseMove(window, { clientX: 200, clientY: 0 });
      expect(onResize).toHaveBeenLastCalledWith([], 0.25);
    });

    it("上下の分割は、縦の位置から割合を決める。入れ子の枝は、道筋で示す", () => {
      const { onResize, separators } = setup();
      fireEvent.mouseDown(separators[1]);
      fireEvent.mouseMove(window, { clientX: 0, clientY: 150 });
      expect(onResize).toHaveBeenLastCalledWith([1], 0.5);
    });

    it("マウスを放したら、動かしても変えない", () => {
      const { onResize, separators } = setup();
      fireEvent.mouseDown(separators[0]);
      fireEvent.mouseUp(window);
      fireEvent.mouseMove(window, { clientX: 300, clientY: 0 });
      expect(onResize).not.toHaveBeenCalled();
    });

    it("ドラッグの途中で枝が消えても、エラーにしない", () => {
      const onResize = vi.fn();
      const { container, unmount } = render(
        <PaneTree
          node={tree}
          activePane={2}
          onFocus={vi.fn()}
          onExit={vi.fn()}
          onTitle={vi.fn()}
          onResize={onResize}
        />,
      );
      fireEvent.mouseDown(
        container.querySelector("[role=separator]") as Element,
      );
      unmount();
      fireEvent.mouseMove(window, { clientX: 300, clientY: 0 });
      fireEvent.mouseUp(window);
      expect(onResize).not.toHaveBeenCalled();
    });

    it("ダブルクリックで、半分に戻す", () => {
      const { onResize, separators } = setup();
      fireEvent.doubleClick(separators[0]);
      expect(onResize).toHaveBeenCalledWith([], 0.5);
    });
  });
});
