import { act, render } from "@testing-library/react";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const terminal = {
    rows: 24,
    cols: 80,
    loadAddon: vi.fn(),
    open: vi.fn(),
    write: vi.fn(),
    dispose: vi.fn(),
    onData: vi.fn(),
    focus: vi.fn(),
  };
  return {
    terminal,
    fit: vi.fn(),
    inputDispose: vi.fn(),
    api: {
      startPty: vi.fn(),
      writePty: vi.fn(),
      resizePty: vi.fn(),
      stopPty: vi.fn(),
      onPtyOutput: vi.fn(),
      onPtyExit: vi.fn(),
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
vi.mock("@xterm/xterm/css/xterm.css", () => ({}));
vi.mock("@/services/tauriApi", () => mocks.api);

import { Terminal } from "@xterm/xterm";
import TerminalView from "@/components/TerminalView";
import { ConfigContext } from "@/configContext";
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
};

const config: Config = {
  fontFamily: "Test Mono",
  fontSize: 18,
  background: "#101010",
  foreground: "#eeeeee",
  shell: null,
  shellArgs: [],
  cwd: null,
  keybindings: DEFAULT_KEYBINDINGS,
};

/** 設定を渡して、表示する. */
const wrap = (ui: ReactElement) => (
  <ConfigContext.Provider value={config}>{ui}</ConfigContext.Provider>
);

/** ResizeObserver の偽物. 作った 1 つを, テストから動かす. */
let resizeCallback: () => void;
const disconnect = vi.fn();

describe("TerminalView", () => {
  let dataHandler: (data: string) => void;
  let outputHandler: (text: string) => void;
  let exitHandler: () => void;
  const onExit = vi.fn();
  const unlistenOutput = vi.fn();
  const unlistenExit = vi.fn();

  beforeEach(() => {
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

  it("表示したら、端末を開いてシェルを起動する", async () => {
    const { container } = render(
      wrap(<TerminalView id={3} active={false} onExit={onExit} />),
    );
    await act(async () => {});
    expect(mocks.terminal.open).toHaveBeenCalledWith(
      container.querySelector(".terminal-view"),
    );
    expect(mocks.fit).toHaveBeenCalled();
    expect(mocks.api.startPty).toHaveBeenCalledWith(3, 24, 80);
    expect(mocks.api.onPtyOutput).toHaveBeenCalledWith(3, expect.any(Function));
    expect(mocks.api.onPtyExit).toHaveBeenCalledWith(3, expect.any(Function));
  });

  it("設定のフォントと配色で、端末を作る", async () => {
    render(wrap(<TerminalView id={3} active={false} onExit={onExit} />));
    await act(async () => {});
    expect(Terminal).toHaveBeenCalledWith(
      expect.objectContaining({
        fontFamily: "Test Mono",
        fontSize: 18,
        theme: { background: "#101010", foreground: "#eeeeee" },
      }),
    );
  });

  it("キー入力を疑似端末へ送る", async () => {
    render(wrap(<TerminalView id={3} active={false} onExit={onExit} />));
    await act(async () => {});
    dataHandler("ls\r");
    expect(mocks.api.writePty).toHaveBeenCalledWith(3, "ls\r");
  });

  it("疑似端末の出力を端末に書く", async () => {
    render(wrap(<TerminalView id={3} active={false} onExit={onExit} />));
    await act(async () => {});
    outputHandler("hello");
    expect(mocks.terminal.write).toHaveBeenCalledWith("hello");
  });

  it("疑似端末の中のプロセスが終了したら、onExit を呼ぶ", async () => {
    render(wrap(<TerminalView id={3} active={false} onExit={onExit} />));
    await act(async () => {});
    exitHandler();
    expect(onExit).toHaveBeenCalledOnce();
  });

  it("onExit が変わっても、新しい方を呼ぶ", async () => {
    const next = vi.fn();
    const { rerender } = render(
      wrap(<TerminalView id={3} active={false} onExit={onExit} />),
    );
    await act(async () => {});
    rerender(wrap(<TerminalView id={3} active={false} onExit={next} />));
    exitHandler();
    expect(next).toHaveBeenCalledOnce();
    expect(onExit).not.toHaveBeenCalled();
  });

  it("選ばれたら、端末にフォーカスを移す", async () => {
    const { rerender } = render(
      wrap(<TerminalView id={3} active={false} onExit={onExit} />),
    );
    await act(async () => {});
    expect(mocks.terminal.focus).not.toHaveBeenCalled();
    rerender(wrap(<TerminalView id={3} active={true} onExit={onExit} />));
    expect(mocks.terminal.focus).toHaveBeenCalledOnce();
  });

  it("大きさが変わったら、端末に合わせて疑似端末の大きさを変える", async () => {
    render(wrap(<TerminalView id={3} active={false} onExit={onExit} />));
    await act(async () => {});
    mocks.fit.mockClear();
    resizeCallback();
    expect(mocks.fit).toHaveBeenCalledOnce();
    expect(mocks.api.resizePty).toHaveBeenCalledWith(3, 24, 80);
  });

  it("消えるときに、後始末をして疑似端末を終了する", async () => {
    const { unmount } = render(
      wrap(<TerminalView id={3} active={false} onExit={onExit} />),
    );
    await act(async () => {});
    unmount();
    expect(disconnect).toHaveBeenCalled();
    expect(mocks.inputDispose).toHaveBeenCalled();
    expect(unlistenOutput).toHaveBeenCalled();
    expect(unlistenExit).toHaveBeenCalled();
    expect(mocks.api.stopPty).toHaveBeenCalledWith(3);
    expect(mocks.terminal.dispose).toHaveBeenCalled();
  });

  it("受け取りの登録が終わる前に消えたら、登録を解除して、起動しない", async () => {
    const { unmount } = render(
      wrap(<TerminalView id={3} active={false} onExit={onExit} />),
    );
    unmount();
    await act(async () => {});
    expect(unlistenOutput).toHaveBeenCalled();
    expect(unlistenExit).toHaveBeenCalled();
    expect(mocks.api.startPty).not.toHaveBeenCalled();
  });

  it("起動に失敗したら、端末に理由を書く", async () => {
    mocks.api.startPty.mockRejectedValue("no shell");
    render(wrap(<TerminalView id={3} active={false} onExit={onExit} />));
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
      wrap(<TerminalView id={3} active={false} onExit={onExit} />),
    );
    await act(async () => {});
    dataHandler("x");
    resizeCallback();
    unmount();
    await act(async () => {});
    expect(mocks.terminal.write).not.toHaveBeenCalled();
  });
});
