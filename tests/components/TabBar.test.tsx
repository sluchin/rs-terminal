import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TabBar, { indexAt, tabLabel } from "@/components/TabBar";
import type { ShellChoice } from "@/services/tauriApi";

describe("TabBar", () => {
  const setup = () => {
    const handlers = {
      onSelect: vi.fn(),
      onClose: vi.fn(),
      onRename: vi.fn(),
      onCloseRight: vi.fn(),
      onCloseOthers: vi.fn(),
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
        onRename={vi.fn()}
        onCloseRight={vi.fn()}
        onCloseOthers={vi.fn()}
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
      onRename: vi.fn(),
      onCloseRight: vi.fn(),
      onCloseOthers: vi.fn(),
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

describe("TabBar の右クリックのメニュー", () => {
  const SHELLS: ShellChoice[] = [
    { value: "cmd.exe", label: "cmd.exe" },
    { value: "git-bash", label: "Git Bash" },
  ];
  const setupMenu = (shells: ShellChoice[]) => {
    const onNewWithShell = vi.fn();
    const onClose = vi.fn();
    const onRename = vi.fn();
    const onCloseRight = vi.fn();
    const onCloseOthers = vi.fn();
    render(
      <TabBar
        tabs={[
          { id: 1, serial: 1 },
          { id: 2, serial: 2 },
        ]}
        activeId={1}
        onSelect={vi.fn()}
        onClose={onClose}
        onRename={onRename}
        onCloseRight={onCloseRight}
        onCloseOthers={onCloseOthers}
        onNew={vi.fn()}
        onNewWithShell={onNewWithShell}
        shells={shells}
        onMove={vi.fn()}
      />,
    );
    return { onNewWithShell, onClose, onRename, onCloseRight, onCloseOthers };
  };

  it("タブを右クリックすると、「タブを閉じる」とシェルを選ぶ項目を出し、シェルを選ぶと、そのシェルで新しいタブを作る", () => {
    const { onNewWithShell, onClose } = setupMenu(SHELLS);
    fireEvent.contextMenu(screen.getByText("端末 1"));
    const items = screen.getAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "タブの名前を変える…",
      "タブを閉じる",
      "右のタブを閉じる",
      "他のタブを閉じる",
      "cmd.exe で新しいタブ",
      "Git Bash で新しいタブ",
    ]);
    fireEvent.click(items[5]);
    expect(onNewWithShell).toHaveBeenCalledWith("git-bash");
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("「タブを閉じる」を選ぶと、右クリックしたタブを閉じる (選んでいないタブでも)", () => {
    const { onClose } = setupMenu(SHELLS);
    fireEvent.contextMenu(screen.getByText("端末 2"));
    fireEvent.click(screen.getByRole("menuitem", { name: "タブを閉じる" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledWith(2);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("選べるシェルが無くても、タブでは「タブを閉じる」だけを出す", () => {
    setupMenu([]);
    const prevented = !fireEvent.contextMenu(screen.getByText("端末 1"));
    expect(prevented).toBe(true);
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual([
      "タブの名前を変える…",
      "タブを閉じる",
      "右のタブを閉じる",
      "他のタブを閉じる",
    ]);
  });

  it("「右のタブを閉じる」を選ぶと、右クリックしたタブの ID で onCloseRight を呼ぶ", () => {
    const { onCloseRight, onCloseOthers } = setupMenu(SHELLS);
    fireEvent.contextMenu(screen.getByText("端末 1"));
    fireEvent.click(screen.getByRole("menuitem", { name: "右のタブを閉じる" }));
    expect(onCloseRight).toHaveBeenCalledWith(1);
    expect(onCloseOthers).not.toHaveBeenCalled();
  });

  it("「他のタブを閉じる」を選ぶと、右クリックしたタブの ID で onCloseOthers を呼ぶ", () => {
    const { onCloseRight, onCloseOthers } = setupMenu(SHELLS);
    fireEvent.contextMenu(screen.getByText("端末 2"));
    fireEvent.click(screen.getByRole("menuitem", { name: "他のタブを閉じる" }));
    expect(onCloseOthers).toHaveBeenCalledWith(2);
    expect(onCloseRight).not.toHaveBeenCalled();
  });

  it("いちばん右のタブでは、「右のタブを閉じる」を選べない", () => {
    setupMenu(SHELLS);
    fireEvent.contextMenu(screen.getByText("端末 2"));
    expect(
      screen.getByRole("menuitem", { name: "右のタブを閉じる" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("menuitem", { name: "他のタブを閉じる" }),
    ).toBeEnabled();
  });

  it("タブが 1 つだけのときは、「他のタブを閉じる」を選べない", () => {
    render(
      <TabBar
        tabs={[{ id: 1, serial: 1 }]}
        activeId={1}
        onSelect={vi.fn()}
        onClose={vi.fn()}
        onRename={vi.fn()}
        onCloseRight={vi.fn()}
        onCloseOthers={vi.fn()}
        onNew={vi.fn()}
        onNewWithShell={vi.fn()}
        shells={[]}
        onMove={vi.fn()}
      />,
    );
    fireEvent.contextMenu(screen.getByText("端末 1"));
    expect(
      screen.getByRole("menuitem", { name: "他のタブを閉じる" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("menuitem", { name: "右のタブを閉じる" }),
    ).toBeDisabled();
  });

  it("＋ を右クリックすると、シェルを選ぶ項目だけを出す", () => {
    setupMenu(SHELLS);
    fireEvent.contextMenu(screen.getByLabelText("新しいタブ"));
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual(["cmd.exe で新しいタブ", "Git Bash で新しいタブ"]);
  });

  it("選べるシェルが無いときは、＋ ではメニューを出さない", () => {
    setupMenu([]);
    const prevented = !fireEvent.contextMenu(
      screen.getByLabelText("新しいタブ"),
    );
    expect(prevented).toBe(false);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});

describe("TabBar の右端", () => {
  it("trailing を、タブ列の右端に出す。無ければ、出さない", () => {
    const props = {
      tabs: [{ id: 1, serial: 1 }],
      activeId: 1,
      onSelect: vi.fn(),
      onClose: vi.fn(),
      onRename: vi.fn(),
      onCloseRight: vi.fn(),
      onCloseOthers: vi.fn(),
      onNew: vi.fn(),
      onNewWithShell: vi.fn(),
      shells: [] as ShellChoice[],
      onMove: vi.fn(),
    };
    const { container, rerender } = render(<TabBar {...props} />);
    expect(container.querySelector(".tab-trailing")).toBeNull();
    rerender(<TabBar {...props} trailing={<span>右端</span>} />);
    expect(container.querySelector(".tab-trailing")).toHaveTextContent("右端");
  });
});

describe("tabLabel", () => {
  it("手で付けた名前、端末のタイトル、「端末 N」の順に使う", () => {
    expect(tabLabel({ id: 1, serial: 3, name: "作業", title: "vim" })).toBe(
      "作業",
    );
    expect(tabLabel({ id: 1, serial: 3, title: "  vim  " })).toBe("vim");
    expect(tabLabel({ id: 1, serial: 3, title: "   " })).toBe("端末 3");
    expect(tabLabel({ id: 1, serial: 3 })).toBe("端末 3");
  });
});

describe("TabBar の名前", () => {
  const setupNames = () => {
    const onRename = vi.fn();
    render(
      <TabBar
        tabs={[
          { id: 1, serial: 1, title: "user@host: ~/src" },
          { id: 2, serial: 2, name: "作業" },
        ]}
        activeId={1}
        onSelect={vi.fn()}
        onClose={vi.fn()}
        onRename={onRename}
        onCloseRight={vi.fn()}
        onCloseOthers={vi.fn()}
        onNew={vi.fn()}
        onNewWithShell={vi.fn()}
        shells={[]}
        onMove={vi.fn()}
      />,
    );
    return onRename;
  };
  const startRename = (tab: string) => {
    fireEvent.contextMenu(screen.getByText(tab));
    fireEvent.click(
      screen.getByRole("menuitem", { name: "タブの名前を変える…" }),
    );
    return screen.getByLabelText("タブの名前") as HTMLInputElement;
  };

  it("端末のタイトルと手で付けた名前を、タブに出す (全体は title 属性に)", () => {
    setupNames();
    const tab = screen.getByText("user@host: ~/src");
    expect(tab).toHaveAttribute("title", "user@host: ~/src");
    expect(screen.getByText("作業")).toBeInTheDocument();
    expect(
      screen.getByLabelText("user@host: ~/src を閉じる"),
    ).toBeInTheDocument();
  });

  it("メニューの「タブの名前を変える…」で、いまの名前が入った入力欄が開き、Enter で確定する", () => {
    const onRename = setupNames();
    const input = startRename("user@host: ~/src");
    expect(input.value).toBe("user@host: ~/src");
    fireEvent.change(input, { target: { value: "ビルド" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onRename).toHaveBeenCalledWith(1, "ビルド");
    expect(screen.queryByLabelText("タブの名前")).not.toBeInTheDocument();
  });

  it("Esc で取り消すと、名前を変えない", () => {
    const onRename = setupNames();
    const input = startRename("作業");
    fireEvent.change(input, { target: { value: "別" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(onRename).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("タブの名前")).not.toBeInTheDocument();
  });

  it("ほかの文字のキーでは、確定も取り消しもしない", () => {
    const onRename = setupNames();
    const input = startRename("作業");
    fireEvent.keyDown(input, { key: "a" });
    expect(onRename).not.toHaveBeenCalled();
    expect(screen.getByLabelText("タブの名前")).toBeInTheDocument();
  });

  it("フォーカスが外れたら、確定する", () => {
    const onRename = setupNames();
    const input = startRename("作業");
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.blur(input);
    expect(onRename).toHaveBeenCalledWith(2, "");
    expect(screen.queryByLabelText("タブの名前")).not.toBeInTheDocument();
  });

  it("入力欄を押しても、タブのドラッグを始めない", () => {
    setupNames();
    const input = startRename("作業");
    fireEvent.mouseDown(input, { button: 0, clientX: 10 });
    fireEvent.mouseMove(window, { clientX: 200 });
    fireEvent.mouseUp(window);
    expect(screen.getByLabelText("タブの名前")).toBeInTheDocument();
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
