import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TabBar, { indexAt } from "@/components/TabBar";
import type { ShellChoice } from "@/services/tauriApi";

describe("TabBar", () => {
  const setup = () => {
    const handlers = {
      onSelect: vi.fn(),
      onClose: vi.fn(),
      onNew: vi.fn(),
      onNewWithShell: vi.fn(),
      shells: [] as ShellChoice[],
      onMove: vi.fn(),
    };
    render(
      <TabBar
        tabs={[
          { id: 1, serial: 1 },
          { id: 3, serial: 2 },
        ]}
        activeId={3}
        {...handlers}
      />,
    );
    return handlers;
  };

  it("タブを並べて、選んでいるタブを示す", () => {
    setup();
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual(["端末 1", "端末 2"]);
    expect(tabs[0]).toHaveAttribute("aria-selected", "false");
    expect(tabs[1]).toHaveAttribute("aria-selected", "true");
  });

  it("タブの名前は、並びではなく、タブごとの番号にする", () => {
    render(
      <TabBar
        tabs={[
          { id: 3, serial: 2 },
          { id: 1, serial: 1 },
        ]}
        activeId={1}
        onSelect={vi.fn()}
        onClose={vi.fn()}
        onNew={vi.fn()}
        onNewWithShell={vi.fn()}
        shells={[]}
        onMove={vi.fn()}
      />,
    );
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "端末 2",
      "端末 1",
    ]);
    expect(screen.getByLabelText("端末 2 を閉じる")).toBeInTheDocument();
  });

  it("タブを押すと、選ぶ", () => {
    const { onSelect } = setup();
    fireEvent.click(screen.getByText("端末 1"));
    expect(onSelect).toHaveBeenCalledWith(1);
  });

  it("× を押すと、閉じる", () => {
    const { onClose } = setup();
    fireEvent.click(screen.getByLabelText("端末 2 を閉じる"));
    expect(onClose).toHaveBeenCalledWith(3);
  });

  it("+ を押すと、新しいタブを作る", () => {
    const { onNew } = setup();
    fireEvent.click(screen.getByLabelText("新しいタブ"));
    expect(onNew).toHaveBeenCalledOnce();
  });

  /** 3 つのタブを, 横に 100px ずつ並べたことにする (jsdom には, 配置が無い). */
  const layout = (): HTMLElement[] => {
    const tabs = screen
      .getAllByRole("tab")
      .map((tab) => tab.parentElement as HTMLElement);
    tabs.forEach((tab, index) => {
      tab.getBoundingClientRect = () =>
        ({ left: index * 100, right: index * 100 + 100 }) as DOMRect;
    });
    return tabs;
  };

  const setup3 = () => {
    const handlers = {
      onSelect: vi.fn(),
      onClose: vi.fn(),
      onNew: vi.fn(),
      onNewWithShell: vi.fn(),
      shells: [] as ShellChoice[],
      onMove: vi.fn(),
    };
    render(
      <TabBar
        tabs={[
          { id: 1, serial: 1 },
          { id: 3, serial: 2 },
          { id: 5, serial: 3 },
        ]}
        activeId={1}
        {...handlers}
      />,
    );
    return { ...handlers, tabs: layout() };
  };

  it("タブをマウスで動かして別のタブの上で放すと、その位置へ動かす", () => {
    const { onMove, tabs } = setup3();
    fireEvent.mouseDown(tabs[2], { clientX: 250, button: 0 });
    fireEvent.mouseMove(window, { clientX: 50 });
    fireEvent.mouseUp(window, { clientX: 50 });
    expect(onMove).toHaveBeenCalledWith(5, 0);
  });

  it("ドラッグ中は、ドラッグしているタブと落とす先を目立たせて、放したら戻す", () => {
    const { tabs } = setup3();
    fireEvent.mouseDown(tabs[0], { clientX: 50, button: 0 });
    expect(tabs[0]).not.toHaveClass("tab-dragging");
    fireEvent.mouseMove(window, { clientX: 150 });
    expect(tabs[0]).toHaveClass("tab-dragging");
    expect(tabs[1]).toHaveClass("tab-drop-target");
    fireEvent.mouseMove(window, { clientX: 50 });
    expect(tabs[0]).not.toHaveClass("tab-drop-target");
    fireEvent.mouseUp(window);
    expect(tabs[0]).not.toHaveClass("tab-dragging");
    expect(tabs[1]).not.toHaveClass("tab-drop-target");
  });

  it("少ししか動かさないときは、ドラッグにせず、動かさない", () => {
    const { onMove, tabs } = setup3();
    fireEvent.mouseDown(tabs[0], { clientX: 50, button: 0 });
    fireEvent.mouseMove(window, { clientX: 52 });
    expect(tabs[0]).not.toHaveClass("tab-dragging");
    fireEvent.mouseUp(window);
    expect(onMove).not.toHaveBeenCalled();
  });

  it("右端のタブより右で放すと、最後へ動かす", () => {
    const { onMove, tabs } = setup3();
    fireEvent.mouseDown(tabs[0], { clientX: 50, button: 0 });
    fireEvent.mouseMove(window, { clientX: 900 });
    fireEvent.mouseUp(window);
    expect(onMove).toHaveBeenCalledWith(1, 2);
  });

  it("左ボタン以外と、閉じるボタンからは、ドラッグを始めない", () => {
    const { onMove, tabs } = setup3();
    fireEvent.mouseDown(tabs[0], { clientX: 50, button: 2 });
    fireEvent.mouseMove(window, { clientX: 250 });
    fireEvent.mouseUp(window);
    fireEvent.mouseDown(screen.getByLabelText("端末 1 を閉じる"), {
      clientX: 50,
      button: 0,
    });
    fireEvent.mouseMove(window, { clientX: 250 });
    fireEvent.mouseUp(window);
    expect(onMove).not.toHaveBeenCalled();
  });

  it("ドラッグの途中で外すと、窓の外で放しても、見た目を戻す", () => {
    const { tabs } = setup3();
    fireEvent.mouseDown(tabs[1], { clientX: 150, button: 0 });
    fireEvent.mouseMove(window, { clientX: 250 });
    expect(tabs[1]).toHaveClass("tab-dragging");
    fireEvent.mouseUp(window);
    expect(tabs[1]).not.toHaveClass("tab-dragging");
  });
});

describe("TabBar のシェルのメニュー", () => {
  const SHELLS: ShellChoice[] = [
    { value: "cmd.exe", label: "cmd.exe" },
    { value: "git-bash", label: "Git Bash" },
  ];
  const setupMenu = (shells: ShellChoice[]) => {
    const onNewWithShell = vi.fn();
    render(
      <TabBar
        tabs={[{ id: 1, serial: 1 }]}
        activeId={1}
        onSelect={vi.fn()}
        onClose={vi.fn()}
        onNew={vi.fn()}
        onNewWithShell={onNewWithShell}
        shells={shells}
        onMove={vi.fn()}
      />,
    );
    return onNewWithShell;
  };

  it("タブを右クリックすると、シェルを選ぶメニューを出し、選ぶと、そのシェルで新しいタブを作る", () => {
    const onNewWithShell = setupMenu(SHELLS);
    fireEvent.contextMenu(screen.getByText("端末 1"));
    const items = screen.getAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "cmd.exe で新しいタブ",
      "Git Bash で新しいタブ",
    ]);
    fireEvent.click(items[1]);
    expect(onNewWithShell).toHaveBeenCalledWith("git-bash");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("＋ を右クリックしても、同じメニューを出す", () => {
    setupMenu(SHELLS);
    fireEvent.contextMenu(screen.getByLabelText("新しいタブ"));
    expect(screen.getAllByRole("menuitem")).toHaveLength(2);
  });

  it("選べるシェルが無いときは、メニューを出さない", () => {
    setupMenu([]);
    const prevented = !fireEvent.contextMenu(screen.getByText("端末 1"));
    expect(prevented).toBe(false);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});

describe("indexAt", () => {
  const rects = [
    { left: 0, right: 100 },
    { left: 100, right: 200 },
  ];

  it("位置に当たるタブの番号を返す。両端の外は、いちばん近いタブにする", () => {
    expect(indexAt(50, rects)).toBe(0);
    expect(indexAt(150, rects)).toBe(1);
    expect(indexAt(-10, rects)).toBe(0);
    expect(indexAt(999, rects)).toBe(1);
  });

  it("タブが無いときは、0 を返す", () => {
    expect(indexAt(10, [])).toBe(0);
  });
});
