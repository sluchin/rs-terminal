import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const terminal = {
    rows: 24,
    options: {} as Record<string, unknown>,
    cols: 80,
    loadAddon: vi.fn(),
    open: vi.fn(),
    write: vi.fn(),
    dispose: vi.fn(),
    onData: vi.fn(),
    onTitleChange: vi.fn(),
    focus: vi.fn(),
    getSelection: vi.fn(),
    paste: vi.fn(),
  };
  const search = {
    findNext: vi.fn(),
    findPrevious: vi.fn(),
    clearDecorations: vi.fn(),
  };
  return {
    terminal,
    search,
    fit: vi.fn(),
    webgl: { onContextLoss: vi.fn(), dispose: vi.fn() },
    webglFails: false,
    inputDispose: vi.fn(),
    titleDispose: vi.fn(),
    api: {
      startPty: vi.fn(),
      writePty: vi.fn(),
      resizePty: vi.fn(),
      stopPty: vi.fn(),
      onPtyOutput: vi.fn(),
      onPtyExit: vi.fn(),
      readClipboard: vi.fn(),
      writeClipboard: vi.fn(),
    },
  };
});

vi.mock("@xterm/xterm", () => ({
  Terminal: vi.fn(function () {
    return mocks.terminal;
  }),
}));
vi.mock("@xterm/addon-fit", () => ({
  FitAddon: vi.fn(function () {
    return { fit: mocks.fit };
  }),
}));
vi.mock("@xterm/addon-search", () => ({
  SearchAddon: vi.fn(function () {
    return mocks.search;
  }),
}));
vi.mock("@xterm/addon-webgl", () => ({
  WebglAddon: vi.fn(function () {
    if (mocks.webglFails) throw new Error("no WebGL");
    return mocks.webgl;
  }),
}));
vi.mock("@xterm/xterm/css/xterm.css", () => ({}));
vi.mock("@/services/tauriApi", () => mocks.api);

import { Terminal } from "@xterm/xterm";
import TerminalView from "@/components/TerminalView";
import { ConfigContext } from "@/configContext";
import { PaneRegistryContext, type PaneRegistry } from "@/paneRegistry";
import type { Config, Keybindings } from "@/services/tauriApi";

const DEFAULT_KEYBINDINGS: Keybindings = {
  newTab: "Mod+Shift+T",
  closePane: "Mod+Shift+W",
  splitRow: "Mod+Shift+E",
  splitColumn: "Mod+Shift+O",
  nextTab: "Mod+PageDown",
  prevTab: "Mod+PageUp",
  moveTabNext: "Mod+Shift+PageDown",
  moveTabPrev: "Mod+Shift+PageUp",
  find: "Mod+Shift+F",
  copy: "Mod+Shift+C",
  paste: "Mod+Shift+V",
};

const config: Config = {
  fontFamily: "Test Mono",
  fontSize: 18,
  scrollback: 5000,
  background: "#101010",
  foreground: "#eeeeee",
  shell: null,
  shellArgs: [],
  cwd: null,
  logAppend: true,
  logPlain: true,
  logTimestamp: false,
  imeWorkaround: true,
  checkForUpdates: true,
  keybindings: DEFAULT_KEYBINDINGS,
};

/** 設定を渡して, 表示する. */
const wrap = (ui: ReactElement, value: Config = config) => (
  <ConfigContext.Provider value={value}>{ui}</ConfigContext.Provider>
);

/** ResizeObserver の偽物. 作った 1 つを, テストから動かす. */
let resizeCallback: () => void;
const disconnect = vi.fn();

/** 大文字と小文字の区別も正規表現も, 使わない検索の設定. */
const NO_FLAGS = { caseSensitive: false, regex: false };

describe("TerminalView", () => {
  let dataHandler: (data: string) => void;
  let outputHandler: (text: string) => void;
  let exitHandler: () => void;
  let titleHandler: (title: string) => void;
  const onExit = vi.fn();
  const onTitle = vi.fn();
  const unlistenOutput = vi.fn();
  const unlistenExit = vi.fn();

  beforeEach(() => {
    // jsdom はレイアウトしないので, 表示されていることにする
    vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([
      {},
    ] as unknown as DOMRectList);
    vi.clearAllMocks();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          resizeCallback = callback;
        }
        observe = vi.fn();
        disconnect = disconnect;
      },
    );
    mocks.terminal.onData.mockImplementation((handler) => {
      dataHandler = handler;
      return { dispose: mocks.inputDispose };
    });
    mocks.terminal.onTitleChange.mockImplementation((handler) => {
      titleHandler = handler;
      return { dispose: mocks.titleDispose };
    });
    mocks.api.startPty.mockResolvedValue(undefined);
    mocks.api.writePty.mockResolvedValue(undefined);
    mocks.api.resizePty.mockResolvedValue(undefined);
    mocks.api.stopPty.mockResolvedValue(undefined);
    mocks.api.onPtyOutput.mockImplementation(async (_id, handler) => {
      outputHandler = handler;
      return unlistenOutput;
    });
    mocks.api.onPtyExit.mockImplementation(async (_id, handler) => {
      exitHandler = handler;
      return unlistenExit;
    });
  });

  it("画面にシェルが決まっていたら、そのシェルで起動する", async () => {
    render(
      wrap(
        <TerminalView
          id={3}
          shell="git-bash"
          active={false}
          onExit={onExit}
          onTitle={onTitle}
        />,
      ),
    );
    await act(async () => {});
    expect(mocks.api.startPty).toHaveBeenCalledWith(3, 24, 80, "git-bash");
  });

  it("表示したら、端末を開いてシェルを起動する", async () => {
    const { container } = render(
      wrap(
        <TerminalView
          id={3}
          active={false}
          onExit={onExit}
          onTitle={onTitle}
        />,
      ),
    );
    await act(async () => {});
    expect(mocks.terminal.open).toHaveBeenCalledWith(
      container.querySelector(".terminal-view"),
    );
    expect(mocks.fit).toHaveBeenCalled();
    expect(mocks.api.startPty).toHaveBeenCalledWith(3, 24, 80, null);
    expect(mocks.api.onPtyOutput).toHaveBeenCalledWith(3, expect.any(Function));
    expect(mocks.api.onPtyExit).toHaveBeenCalledWith(3, expect.any(Function));
  });

  it("設定のフォントと配色で、端末を作る", async () => {
    render(
      wrap(
        <TerminalView
          id={3}
          active={false}
          onExit={onExit}
          onTitle={onTitle}
        />,
      ),
    );
    await act(async () => {});
    expect(Terminal).toHaveBeenCalledWith(
      expect.objectContaining({
        fontFamily: "Test Mono",
        fontSize: 18,
        scrollback: 5000,
        theme: { background: "#101010", foreground: "#eeeeee" },
      }),
    );
  });

  it("WebGL で描画し, コンテキストを失ったらやめる", () => {
    render(
      wrap(<TerminalView id={1} active onExit={onExit} onTitle={onTitle} />),
    );
    expect(mocks.terminal.loadAddon).toHaveBeenCalledWith(mocks.webgl);
    const lose = mocks.webgl.onContextLoss.mock.calls[0][0] as () => void;
    lose();
    expect(mocks.webgl.dispose).toHaveBeenCalled();
  });

  it("WebGL を使えなくても, 端末を表示する", async () => {
    mocks.webglFails = true;
    try {
      render(
        wrap(<TerminalView id={1} active onExit={onExit} onTitle={onTitle} />),
      );
      await act(async () => {});
      expect(mocks.terminal.loadAddon).not.toHaveBeenCalledWith(mocks.webgl);
      expect(mocks.api.startPty).toHaveBeenCalled();
    } finally {
      mocks.webglFails = false;
    }
  });

  it("開始のない変換の確定は, xterm.js に渡さない (文字の重複を防ぐ)", () => {
    const { unmount } = render(
      wrap(<TerminalView id={1} active onExit={onExit} onTitle={onTitle} />),
    );
    const container = mocks.terminal.open.mock.calls[0][0] as HTMLElement;
    const textarea = container.appendChild(document.createElement("textarea"));
    const received = vi.fn();
    textarea.addEventListener("compositionend", received);
    const end = (): void => {
      fireEvent.compositionEnd(textarea);
    };

    // 変換中のキーがなければ, 渡す (ほかに送る経路がない)
    end();
    expect(received).toHaveBeenCalledTimes(1);

    // 開始がなく, 変換中のキーがあれば, 渡さない
    fireEvent.keyDown(textarea, { keyCode: 229 });
    end();
    expect(received).toHaveBeenCalledTimes(1);

    // 開始があれば, 渡す
    fireEvent.keyDown(textarea, { keyCode: 229 });
    fireEvent.compositionStart(textarea);
    end();
    expect(received).toHaveBeenCalledTimes(2);

    unmount();
    fireEvent.keyDown(textarea, { keyCode: 229 });
    end();
    expect(received).toHaveBeenCalledTimes(3);
  });

  it("設定で対応を切ると, イベントを止めず, 入力欄も空にしない", () => {
    vi.useFakeTimers();
    try {
      render(
        wrap(<TerminalView id={1} active onExit={onExit} onTitle={onTitle} />, {
          ...config,
          imeWorkaround: false,
        }),
      );
      const container = mocks.terminal.open.mock.calls[0][0] as HTMLElement;
      const textarea = container.appendChild(
        document.createElement("textarea"),
      );
      const received = vi.fn();
      textarea.addEventListener("compositionend", received);

      textarea.value = "を";
      fireEvent.input(textarea);
      fireEvent.keyDown(textarea, { keyCode: 229 });
      fireEvent.compositionEnd(textarea);
      vi.runAllTimers();
      expect(received).toHaveBeenCalledTimes(1);
      expect(textarea.value).toBe("を");
    } finally {
      vi.useRealTimers();
    }
  });

  it("送ったあとの入力欄は空にする (残った文字の送り直しを防ぐ)", () => {
    vi.useFakeTimers();
    try {
      render(
        wrap(<TerminalView id={1} active onExit={onExit} onTitle={onTitle} />),
      );
      const container = mocks.terminal.open.mock.calls[0][0] as HTMLElement;
      const textarea = container.appendChild(
        document.createElement("textarea"),
      );

      textarea.value = " ";
      fireEvent.input(textarea);
      expect(textarea.value).toBe(" ");
      vi.runAllTimers();
      expect(textarea.value).toBe("");

      // 変換中の入力は, 残す
      textarea.value = "ｗ";
      fireEvent.input(textarea, { isComposing: true });
      vi.runAllTimers();
      expect(textarea.value).toBe("ｗ");

      fireEvent.compositionEnd(textarea);
      vi.runAllTimers();
      expect(textarea.value).toBe("");

      // 空にする前に次の変換が始まれば, 残す
      textarea.value = "を";
      fireEvent.compositionEnd(textarea);
      fireEvent.compositionStart(textarea);
      vi.runAllTimers();
      expect(textarea.value).toBe("を");
    } finally {
      vi.useRealTimers();
    }
  });

  it("キー入力を疑似端末へ送る", async () => {
    render(
      wrap(
        <TerminalView
          id={3}
          active={false}
          onExit={onExit}
          onTitle={onTitle}
        />,
      ),
    );
    await act(async () => {});
    dataHandler("ls\r");
    expect(mocks.api.writePty).toHaveBeenCalledWith(3, "ls\r");
  });

  it("端末のタイトルが変わったら、onTitle を呼ぶ", async () => {
    render(
      wrap(
        <TerminalView
          id={3}
          active={false}
          onExit={onExit}
          onTitle={onTitle}
        />,
      ),
    );
    await act(async () => {});
    titleHandler("user@host: ~/src");
    expect(onTitle).toHaveBeenCalledWith("user@host: ~/src");
  });

  it("疑似端末の出力を端末に書く", async () => {
    render(
      wrap(
        <TerminalView
          id={3}
          active={false}
          onExit={onExit}
          onTitle={onTitle}
        />,
      ),
    );
    await act(async () => {});
    outputHandler("hello");
    expect(mocks.terminal.write).toHaveBeenCalledWith("hello");
  });

  it("疑似端末の中のプロセスが終了したら、onExit を呼ぶ", async () => {
    render(
      wrap(
        <TerminalView
          id={3}
          active={false}
          onExit={onExit}
          onTitle={onTitle}
        />,
      ),
    );
    await act(async () => {});
    exitHandler();
    expect(onExit).toHaveBeenCalledOnce();
  });

  it("表示の設定が変わったら、端末は作り直さず、見た目と大きさだけ変える", async () => {
    const { rerender } = render(
      wrap(
        <TerminalView
          id={3}
          active={false}
          onExit={onExit}
          onTitle={onTitle}
        />,
      ),
    );
    await act(async () => {});
    vi.clearAllMocks();
    const next: Config = {
      ...config,
      fontFamily: "Next Mono",
      fontSize: 22,
      scrollback: 777,
      background: "#000000",
      foreground: "#ffffff",
    };
    rerender(
      <ConfigContext.Provider value={next}>
        <TerminalView id={3} active={false} onExit={onExit} onTitle={onTitle} />
      </ConfigContext.Provider>,
    );
    expect(Terminal).not.toHaveBeenCalled();
    expect(mocks.api.stopPty).not.toHaveBeenCalled();
    expect(mocks.api.startPty).not.toHaveBeenCalled();
    expect(mocks.terminal.options).toMatchObject({
      fontFamily: "Next Mono",
      fontSize: 22,
      scrollback: 777,
      theme: { background: "#000000", foreground: "#ffffff" },
    });
    expect(mocks.fit).toHaveBeenCalled();
    expect(mocks.api.resizePty).toHaveBeenCalledWith(3, 24, 80);
  });

  it("onExit が変わっても、新しい方を呼ぶ", async () => {
    const next = vi.fn();
    const { rerender } = render(
      wrap(
        <TerminalView
          id={3}
          active={false}
          onExit={onExit}
          onTitle={onTitle}
        />,
      ),
    );
    await act(async () => {});
    rerender(
      wrap(
        <TerminalView id={3} active={false} onExit={next} onTitle={onTitle} />,
      ),
    );
    exitHandler();
    expect(next).toHaveBeenCalledOnce();
    expect(onExit).not.toHaveBeenCalled();
  });

  it("選ばれたら、端末にフォーカスを移す", async () => {
    const { rerender } = render(
      wrap(
        <TerminalView
          id={3}
          active={false}
          onExit={onExit}
          onTitle={onTitle}
        />,
      ),
    );
    await act(async () => {});
    expect(mocks.terminal.focus).not.toHaveBeenCalled();
    rerender(
      wrap(
        <TerminalView id={3} active={true} onExit={onExit} onTitle={onTitle} />,
      ),
    );
    expect(mocks.terminal.focus).toHaveBeenCalledOnce();
  });

  it("大きさが変わったら、端末に合わせて疑似端末の大きさを変える", async () => {
    render(
      wrap(
        <TerminalView
          id={3}
          active={false}
          onExit={onExit}
          onTitle={onTitle}
        />,
      ),
    );
    await act(async () => {});
    mocks.fit.mockClear();
    resizeCallback();
    expect(mocks.fit).toHaveBeenCalledOnce();
    expect(mocks.api.resizePty).toHaveBeenCalledWith(3, 24, 80);
  });

  it("非表示のあいだは、大きさを変えない (出力の崩れを防ぐ)", async () => {
    render(
      wrap(
        <TerminalView
          id={3}
          active={false}
          onExit={onExit}
          onTitle={onTitle}
        />,
      ),
    );
    await act(async () => {});
    mocks.fit.mockClear();
    mocks.api.resizePty.mockClear();
    vi.mocked(Element.prototype.getClientRects).mockReturnValue(
      [] as unknown as DOMRectList,
    );
    resizeCallback();
    expect(mocks.fit).not.toHaveBeenCalled();
    expect(mocks.api.resizePty).not.toHaveBeenCalled();
  });

  it("消えるときに、後始末をして疑似端末を終了する", async () => {
    const { unmount } = render(
      wrap(
        <TerminalView
          id={3}
          active={false}
          onExit={onExit}
          onTitle={onTitle}
        />,
      ),
    );
    await act(async () => {});
    unmount();
    expect(disconnect).toHaveBeenCalled();
    expect(mocks.inputDispose).toHaveBeenCalled();
    expect(mocks.titleDispose).toHaveBeenCalled();
    expect(unlistenOutput).toHaveBeenCalled();
    expect(unlistenExit).toHaveBeenCalled();
    expect(mocks.api.stopPty).toHaveBeenCalledWith(3);
    expect(mocks.terminal.dispose).toHaveBeenCalled();
  });

  it("受け取りの登録が終わる前に消えたら、登録を解除して、起動しない", async () => {
    const { unmount } = render(
      wrap(
        <TerminalView
          id={3}
          active={false}
          onExit={onExit}
          onTitle={onTitle}
        />,
      ),
    );
    unmount();
    await act(async () => {});
    expect(unlistenOutput).toHaveBeenCalled();
    expect(unlistenExit).toHaveBeenCalled();
    expect(mocks.api.startPty).not.toHaveBeenCalled();
  });

  it("起動に失敗したら、端末に理由を書く", async () => {
    mocks.api.startPty.mockRejectedValue("no shell");
    render(
      wrap(
        <TerminalView
          id={3}
          active={false}
          onExit={onExit}
          onTitle={onTitle}
        />,
      ),
    );
    await act(async () => {});
    expect(mocks.terminal.write).toHaveBeenCalledWith(
      expect.stringContaining("no shell"),
    );
  });

  it("書き込み、サイズ変更、終了の失敗は、画面に出さず記録だけにする", async () => {
    mocks.api.writePty.mockRejectedValue("w");
    mocks.api.resizePty.mockRejectedValue("r");
    mocks.api.stopPty.mockRejectedValue("s");
    const { unmount } = render(
      wrap(
        <TerminalView
          id={3}
          active={false}
          onExit={onExit}
          onTitle={onTitle}
        />,
      ),
    );
    await act(async () => {});
    dataHandler("x");
    resizeCallback();
    unmount();
    await act(async () => {});
    expect(mocks.terminal.write).not.toHaveBeenCalled();
  });

  describe("画面の操作 (検索、コピー、貼り付け)", () => {
    const setup = async () => {
      const registry: PaneRegistry = new Map();
      const view = render(
        <PaneRegistryContext.Provider value={registry}>
          {wrap(
            <TerminalView
              id={3}
              active={false}
              onExit={onExit}
              onTitle={onTitle}
            />,
          )}
        </PaneRegistryContext.Provider>,
      );
      await act(async () => {});
      return { registry, ...view };
    };

    it("表示するあいだ、画面の ID で登録する", async () => {
      const { registry, unmount } = await setup();
      expect(registry.has(3)).toBe(true);
      unmount();
      expect(registry.has(3)).toBe(false);
    });

    it("選んだ文字列を、クリップボードへコピーする", async () => {
      const { registry } = await setup();
      mocks.terminal.getSelection.mockReturnValue("selected");
      await registry.get(3)?.copy();
      expect(mocks.api.writeClipboard).toHaveBeenCalledWith("selected");
    });

    it("何も選んでいなければ、コピーしない", async () => {
      const { registry } = await setup();
      mocks.terminal.getSelection.mockReturnValue("");
      await registry.get(3)?.copy();
      expect(mocks.api.writeClipboard).not.toHaveBeenCalled();
    });

    it("クリップボードの文字列を、端末へ貼り付ける", async () => {
      const { registry } = await setup();
      mocks.api.readClipboard.mockResolvedValue("pasted text");
      await registry.get(3)?.paste();
      expect(mocks.terminal.paste).toHaveBeenCalledWith("pasted text");
    });

    describe("右クリックのメニュー", () => {
      const openMenu = async (selection: string) => {
        mocks.terminal.getSelection.mockReturnValue(selection);
        const view = await setup();
        fireEvent.contextMenu(
          view.container.querySelector(".terminal-wrapper")!,
          {
            clientX: 12,
            clientY: 34,
          },
        );
        return view;
      };

      it("右クリックで、クリックした位置にメニューを開く", async () => {
        await openMenu("abc");
        const menu = screen.getByRole("menu");
        expect(menu.style.left).toBe("12px");
        expect(menu.style.top).toBe("34px");
      });

      it("選んでいる文字列があれば、コピーできる。選ぶと、コピーして閉じる", async () => {
        await openMenu("abc");
        fireEvent.click(screen.getByRole("menuitem", { name: "コピー" }));
        await act(async () => {});
        expect(mocks.api.writeClipboard).toHaveBeenCalledWith("abc");
        expect(screen.queryByRole("menu")).toBeNull();
        expect(mocks.terminal.focus).toHaveBeenCalled();
      });

      it("何も選んでいなければ、コピーは選べない", async () => {
        await openMenu("");
        expect(
          (
            screen.getByRole("menuitem", {
              name: "コピー",
            }) as HTMLButtonElement
          ).disabled,
        ).toBe(true);
      });

      it("貼り付けを選ぶと、クリップボードの文字列を貼り付ける", async () => {
        mocks.api.readClipboard.mockResolvedValue("pasted");
        await openMenu("");
        fireEvent.click(screen.getByRole("menuitem", { name: "貼り付け" }));
        await act(async () => {});
        expect(mocks.terminal.paste).toHaveBeenCalledWith("pasted");
      });

      it("貼り付けに失敗しても、例外にしない", async () => {
        mocks.api.readClipboard.mockRejectedValue(new Error("denied"));
        await openMenu("");
        fireEvent.click(screen.getByRole("menuitem", { name: "貼り付け" }));
        await act(async () => {});
        expect(mocks.terminal.paste).not.toHaveBeenCalled();
      });

      it("検索を選ぶと、検索の入力欄を開く", async () => {
        await openMenu("");
        fireEvent.click(screen.getByRole("menuitem", { name: "検索" }));
        await act(async () => {});
        expect(screen.getByLabelText("検索")).toBeTruthy();
      });

      it("Esc で閉じる", async () => {
        await openMenu("");
        fireEvent.keyDown(window, { key: "Escape" });
        expect(screen.queryByRole("menu")).toBeNull();
      });
    });

    it("検索を開くと、入力欄を表示してフォーカスする", async () => {
      const { registry } = await setup();
      expect(screen.queryByRole("search")).toBeNull();
      await act(async () => registry.get(3)?.find());
      const input = screen.getByLabelText("検索");
      expect(input).toHaveFocus();
    });

    it("開いたまま、もう一度開くと、入力欄を選び直す", async () => {
      const { registry } = await setup();
      await act(async () => registry.get(3)?.find());
      const input = screen.getByLabelText("検索") as HTMLInputElement;
      fireEvent.change(input, { target: { value: "abc" } });
      (document.activeElement as HTMLElement).blur();
      await act(async () => registry.get(3)?.find());
      expect(input).toHaveFocus();
    });

    it("入力するたびに、続けて検索する。空にしたら、検索しない", async () => {
      const { registry } = await setup();
      await act(async () => registry.get(3)?.find());
      const input = screen.getByLabelText("検索");
      fireEvent.change(input, { target: { value: "abc" } });
      expect(mocks.search.findNext).toHaveBeenCalledWith("abc", {
        caseSensitive: false,
        regex: false,
        incremental: true,
      });
      mocks.search.findNext.mockClear();
      fireEvent.change(input, { target: { value: "" } });
      expect(mocks.search.findNext).not.toHaveBeenCalled();
    });

    it("Enter で次を、Shift+Enter で前を検索する", async () => {
      const { registry } = await setup();
      await act(async () => registry.get(3)?.find());
      const input = screen.getByLabelText("検索");
      fireEvent.change(input, { target: { value: "abc" } });
      mocks.search.findNext.mockClear();
      fireEvent.keyDown(input, { key: "Enter" });
      expect(mocks.search.findNext).toHaveBeenCalledWith("abc", NO_FLAGS);
      fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
      expect(mocks.search.findPrevious).toHaveBeenCalledWith("abc", NO_FLAGS);
    });

    it("入力が空なら、Enter でも検索しない。ほかのキーも、何もしない", async () => {
      const { registry } = await setup();
      await act(async () => registry.get(3)?.find());
      const input = screen.getByLabelText("検索");
      fireEvent.keyDown(input, { key: "Enter" });
      fireEvent.keyDown(input, { key: "a" });
      expect(mocks.search.findNext).not.toHaveBeenCalled();
      expect(mocks.search.findPrevious).not.toHaveBeenCalled();
    });

    it("ボタンで、前後を検索する。入力が空なら、押せない", async () => {
      const { registry } = await setup();
      await act(async () => registry.get(3)?.find());
      expect(screen.getByLabelText("次を検索")).toBeDisabled();
      fireEvent.change(screen.getByLabelText("検索"), {
        target: { value: "abc" },
      });
      mocks.search.findNext.mockClear();
      fireEvent.click(screen.getByLabelText("次を検索"));
      expect(mocks.search.findNext).toHaveBeenCalledWith("abc", NO_FLAGS);
      fireEvent.click(screen.getByLabelText("前を検索"));
      expect(mocks.search.findPrevious).toHaveBeenCalledWith("abc", NO_FLAGS);
    });

    it("大文字と小文字の区別と、正規表現を切り替えて、検索し直す", async () => {
      const { registry } = await setup();
      await act(async () => registry.get(3)?.find());
      const caseButton = screen.getByLabelText("大文字と小文字を区別する");
      const regexButton = screen.getByLabelText("正規表現");
      expect(caseButton.getAttribute("aria-pressed")).toBe("false");
      // 入力が空のあいだは, 切り替えても検索しない
      fireEvent.click(caseButton);
      expect(mocks.search.findNext).not.toHaveBeenCalled();
      expect(caseButton.getAttribute("aria-pressed")).toBe("true");
      const input = screen.getByLabelText("検索");
      fireEvent.change(input, { target: { value: "a.c" } });
      expect(mocks.search.findNext).toHaveBeenLastCalledWith("a.c", {
        caseSensitive: true,
        regex: false,
        incremental: true,
      });
      fireEvent.click(regexButton);
      expect(regexButton.getAttribute("aria-pressed")).toBe("true");
      expect(mocks.search.findNext).toHaveBeenLastCalledWith("a.c", {
        caseSensitive: true,
        regex: true,
      });
      fireEvent.click(caseButton);
      expect(mocks.search.findNext).toHaveBeenLastCalledWith("a.c", {
        caseSensitive: false,
        regex: true,
      });
      fireEvent.click(regexButton);
      fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
      expect(mocks.search.findPrevious).toHaveBeenLastCalledWith(
        "a.c",
        NO_FLAGS,
      );
    });

    it("Esc と閉じるボタンで、検索を閉じて、端末にフォーカスを戻す", async () => {
      const { registry } = await setup();
      await act(async () => registry.get(3)?.find());
      fireEvent.keyDown(screen.getByLabelText("検索"), { key: "Escape" });
      expect(screen.queryByRole("search")).toBeNull();
      expect(mocks.search.clearDecorations).toHaveBeenCalled();
      expect(mocks.terminal.focus).toHaveBeenCalled();
      await act(async () => registry.get(3)?.find());
      fireEvent.click(screen.getByLabelText("検索を閉じる"));
      expect(screen.queryByRole("search")).toBeNull();
    });
  });
});
