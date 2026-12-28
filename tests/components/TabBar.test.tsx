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
      onPaneAction: vi.fn(),
      onTogglePin: vi.fn(),
      hasSelection: () => true,
      shortcuts: {},
      onCloseOthers: vi.fn(),
      onNew: vi.fn(),
      onNewWithShell: vi.fn(),
      onOpenAsAdmin: vi.fn(),
      adminShells: [] as ShellChoice[],
      shells: [] as ShellChoice[],
      onMove: vi.fn(),
    };
    render(<TabBar tabs={[{ id: 1 }, { id: 3 }]} activeId={3} {...handlers} />);
    return handlers;
  };

  it("タブを並べて、選んでいるタブを示す", () => {
    setup();
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual([
      "ターミナル",
      "ターミナル",
    ]);
    expect(tabs[0]).toHaveAttribute("aria-selected", "false");
    expect(tabs[1]).toHaveAttribute("aria-selected", "true");
  });

  it("タブを押すと、選ぶ", () => {
    const { onSelect } = setup();
    fireEvent.click(screen.getAllByText("ターミナル")[0]);
    expect(onSelect).toHaveBeenCalledWith(1);
  });

  it("× を押すと、閉じる", () => {
    const { onClose } = setup();
    fireEvent.click(screen.getAllByLabelText("ターミナル を閉じる")[1]);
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
      onPaneAction: vi.fn(),
      onTogglePin: vi.fn(),
      hasSelection: () => true,
      shortcuts: {},
      onCloseOthers: vi.fn(),
      onNew: vi.fn(),
      onNewWithShell: vi.fn(),
      onOpenAsAdmin: vi.fn(),
      adminShells: [] as ShellChoice[],
      shells: [] as ShellChoice[],
      onMove: vi.fn(),
    };
    render(
      <TabBar
        tabs={[{ id: 1 }, { id: 3 }, { id: 5 }]}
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
    fireEvent.mouseDown(screen.getAllByLabelText("ターミナル を閉じる")[0], {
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
  const setupMenu = (
    shells: ShellChoice[],
    adminShells: ShellChoice[] = [],
  ) => {
    const onNewWithShell = vi.fn();
    const onOpenAsAdmin = vi.fn();
    const onClose = vi.fn();
    const onRename = vi.fn();
    const onPaneAction = vi.fn();
    const onCloseOthers = vi.fn();
    render(
      <TabBar
        tabs={[{ id: 1 }, { id: 2 }]}
        activeId={1}
        onSelect={vi.fn()}
        onClose={onClose}
        onRename={onRename}
        onPaneAction={onPaneAction}
        onTogglePin={vi.fn()}
        hasSelection={(id) => id === 1}
        shortcuts={{ copy: "Ctrl+Shift+C" }}
        onCloseOthers={onCloseOthers}
        onNew={vi.fn()}
        onNewWithShell={onNewWithShell}
        shells={shells}
        onOpenAsAdmin={onOpenAsAdmin}
        adminShells={adminShells}
        onMove={vi.fn()}
      />,
    );
    return {
      onNewWithShell,
      onOpenAsAdmin,
      onClose,
      onRename,
      onPaneAction,
      onCloseOthers,
    };
  };

  it("タブを右クリックすると、画面の操作、タブを閉じる項目、シェルを選ぶ項目を出し、シェルを選ぶと、そのシェルで新しいタブを作る", () => {
    const { onNewWithShell, onClose } = setupMenu(SHELLS);
    fireEvent.contextMenu(screen.getAllByText("ターミナル")[0]);
    const items = screen.getAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "検索",
      "コピーCtrl+Shift+C",
      "貼り付け",
      "すべて選択",
      "選択解除",
      "リセット",
      "リセットしてクリア",
      "タブをピン留め",
      "タイトルを設定",
      "他のタブを閉じる",
      "タブを閉じる",
      "cmd.exe で新しいタブ",
      "Git Bash で新しいタブ",
    ]);
    fireEvent.click(items[12]);
    expect(onNewWithShell).toHaveBeenCalledWith("git-bash");
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("管理者として開く項目は、シェルを選ぶ項目の後に出し、選んだシェルの値を渡す", () => {
    const { onOpenAsAdmin, onNewWithShell } = setupMenu(SHELLS, [SHELLS[0]]);
    fireEvent.contextMenu(screen.getByRole("button", { name: "新しいタブ" }));
    const items = screen.getAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "cmd.exe で新しいタブ",
      "Git Bash で新しいタブ",
      "管理者として cmd.exe を開く",
    ]);
    fireEvent.click(items[2]);
    expect(onOpenAsAdmin).toHaveBeenCalledWith("cmd.exe");
    expect(onNewWithShell).not.toHaveBeenCalled();
  });

  it("「タブを閉じる」を選ぶと、右クリックしたタブを閉じる (選んでいないタブでも)", () => {
    const { onClose } = setupMenu(SHELLS);
    fireEvent.contextMenu(screen.getAllByText("ターミナル")[1]);
    fireEvent.click(screen.getByRole("menuitem", { name: "タブを閉じる" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledWith(2);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("選べるシェルが無くても、タブでは、シェルの項目を除いて出す", () => {
    setupMenu([]);
    const prevented = !fireEvent.contextMenu(
      screen.getAllByText("ターミナル")[0],
    );
    expect(prevented).toBe(true);
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual([
      "検索",
      "コピーCtrl+Shift+C",
      "貼り付け",
      "すべて選択",
      "選択解除",
      "リセット",
      "リセットしてクリア",
      "タブをピン留め",
      "タイトルを設定",
      "他のタブを閉じる",
      "タブを閉じる",
    ]);
  });

  it("画面への操作を選ぶと、右クリックしたタブの ID で頼む。選んでいなければ、コピーは押せない", () => {
    const { onPaneAction } = setupMenu(SHELLS);
    fireEvent.contextMenu(screen.getAllByText("ターミナル")[0]);
    const copy = screen.getByRole("menuitem", { name: "コピー" });
    expect(copy).toHaveTextContent("Ctrl+Shift+C");
    fireEvent.click(copy);
    expect(onPaneAction).toHaveBeenCalledWith(1, "copy");
    fireEvent.contextMenu(screen.getAllByText("ターミナル")[1]);
    expect(screen.getByRole("menuitem", { name: "コピー" })).toBeDisabled();
    expect(screen.getByRole("menuitem", { name: "選択解除" })).toBeDisabled();
  });

  it("「他のタブを閉じる」を選ぶと、右クリックしたタブの ID で onCloseOthers を呼ぶ", () => {
    const { onCloseOthers } = setupMenu(SHELLS);
    fireEvent.contextMenu(screen.getAllByText("ターミナル")[1]);
    fireEvent.click(screen.getByRole("menuitem", { name: "他のタブを閉じる" }));
    expect(onCloseOthers).toHaveBeenCalledWith(2);
  });

  it("タブが 1 つだけのときは、「他のタブを閉じる」を選べない", () => {
    render(
      <TabBar
        tabs={[{ id: 1 }]}
        activeId={1}
        onSelect={vi.fn()}
        onClose={vi.fn()}
        onRename={vi.fn()}
        onPaneAction={vi.fn()}
        onTogglePin={vi.fn()}
        hasSelection={() => true}
        shortcuts={{}}
        onCloseOthers={vi.fn()}
        onNew={vi.fn()}
        onNewWithShell={vi.fn()}
        onOpenAsAdmin={vi.fn()}
        adminShells={[]}
        shells={[]}
        onMove={vi.fn()}
      />,
    );
    fireEvent.contextMenu(screen.getAllByText("ターミナル")[0]);
    expect(
      screen.getByRole("menuitem", { name: "他のタブを閉じる" }),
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
      tabs: [{ id: 1 }],
      activeId: 1,
      onSelect: vi.fn(),
      onClose: vi.fn(),
      onRename: vi.fn(),
      onPaneAction: vi.fn(),
      onTogglePin: vi.fn(),
      hasSelection: () => true,
      shortcuts: {},
      onCloseOthers: vi.fn(),
      onNew: vi.fn(),
      onNewWithShell: vi.fn(),
      onOpenAsAdmin: vi.fn(),
      adminShells: [] as ShellChoice[],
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
  it("手で付けた名前、端末のタイトル、「ターミナル」の順に使う", () => {
    expect(tabLabel({ id: 1, name: "作業", title: "vim" })).toBe("作業");
    expect(tabLabel({ id: 1, title: "  vim  " })).toBe("vim");
    expect(tabLabel({ id: 1, title: "   " })).toBe("ターミナル");
    expect(tabLabel({ id: 1 })).toBe("ターミナル");
  });
});

describe("TabBar の名前", () => {
  const setupNames = () => {
    const onRename = vi.fn();
    render(
      <TabBar
        tabs={[
          { id: 1, title: "user@host: ~/src" },
          { id: 2, name: "作業" },
        ]}
        activeId={1}
        onSelect={vi.fn()}
        onClose={vi.fn()}
        onRename={onRename}
        onPaneAction={vi.fn()}
        onTogglePin={vi.fn()}
        hasSelection={() => true}
        shortcuts={{}}
        onCloseOthers={vi.fn()}
        onNew={vi.fn()}
        onNewWithShell={vi.fn()}
        onOpenAsAdmin={vi.fn()}
        adminShells={[]}
        shells={[]}
        onMove={vi.fn()}
      />,
    );
    return onRename;
  };
  const startRename = (tab: string) => {
    fireEvent.contextMenu(screen.getByText(tab));
    fireEvent.click(screen.getByRole("menuitem", { name: "タイトルを設定" }));
    return screen.getByLabelText("タイトル") as HTMLInputElement;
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

  it("メニューの「タイトルを設定」で、いまの名前が入った入力欄が開き、Enter で確定する", () => {
    const onRename = setupNames();
    const input = startRename("user@host: ~/src");
    expect(input.value).toBe("user@host: ~/src");
    fireEvent.change(input, { target: { value: "ビルド" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onRename).toHaveBeenCalledWith(1, "ビルド");
    expect(screen.queryByLabelText("タイトル")).not.toBeInTheDocument();
  });

  it("Esc で取り消すと、名前を変えない", () => {
    const onRename = setupNames();
    const input = startRename("作業");
    fireEvent.change(input, { target: { value: "別" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(onRename).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("タイトル")).not.toBeInTheDocument();
  });

  it("ほかの文字のキーでは、確定も取り消しもしない", () => {
    const onRename = setupNames();
    const input = startRename("作業");
    fireEvent.keyDown(input, { key: "a" });
    expect(onRename).not.toHaveBeenCalled();
    expect(screen.getByLabelText("タイトル")).toBeInTheDocument();
  });

  it("フォーカスが外れたら、確定する", () => {
    const onRename = setupNames();
    const input = startRename("作業");
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.blur(input);
    expect(onRename).toHaveBeenCalledWith(2, "");
    expect(screen.queryByLabelText("タイトル")).not.toBeInTheDocument();
  });

  it("入力欄を押しても、タブのドラッグを始めない", () => {
    setupNames();
    const input = startRename("作業");
    fireEvent.mouseDown(input, { button: 0, clientX: 10 });
    fireEvent.mouseMove(window, { clientX: 200 });
    fireEvent.mouseUp(window);
    expect(screen.getByLabelText("タイトル")).toBeInTheDocument();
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

describe("TabBar のピン留め", () => {
  const show = (onTogglePin = vi.fn()) => {
    render(
      <TabBar
        tabs={[{ id: 1, pinned: true }, { id: 3 }]}
        activeId={1}
        onSelect={vi.fn()}
        onClose={vi.fn()}
        onRename={vi.fn()}
        onCloseOthers={vi.fn()}
        onNew={vi.fn()}
        onNewWithShell={vi.fn()}
        onOpenAsAdmin={vi.fn()}
        adminShells={[]}
        shells={[]}
        onMove={vi.fn()}
        onPaneAction={vi.fn()}
        onTogglePin={onTogglePin}
        hasSelection={() => false}
        shortcuts={{}}
      />,
    );
    return onTogglePin;
  };

  it("閉じるボタンの代わりにピンを出し、メニューで留め外しする", () => {
    const onTogglePin = show();
    expect(screen.getByRole("img", { name: "ピン留め" })).toBeInTheDocument();
    expect(screen.getAllByLabelText("ターミナル を閉じる")).toHaveLength(1);
    fireEvent.contextMenu(screen.getAllByText("ターミナル")[0]);
    fireEvent.click(screen.getByRole("menuitem", { name: "ピン留めを外す" }));
    expect(onTogglePin).toHaveBeenCalledWith(1);
    fireEvent.contextMenu(screen.getAllByText("ターミナル")[1]);
    expect(
      screen.getByRole("menuitem", { name: "タブをピン留め" }),
    ).toBeEnabled();
    expect(
      screen.getByRole("menuitem", { name: "他のタブを閉じる" }),
    ).toBeDisabled();
  });
});
