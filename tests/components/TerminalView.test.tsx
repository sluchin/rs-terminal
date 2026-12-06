import { act, render } from "@testing-library/react";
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

import TerminalView from "@/components/TerminalView";

/** ResizeObserver の偽物. 作った 1 つを, テストから動かす. */
let resizeCallback: () => void;
const disconnect = vi.fn();

describe("TerminalView", () => {
  let dataHandler: (data: string) => void;
  let outputHandler: (text: string) => void;
  let exitHandler: () => void;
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
    mocks.api.onPtyOutput.mockImplementation(async (handler) => {
      outputHandler = handler;
      return unlistenOutput;
    });
    mocks.api.onPtyExit.mockImplementation(async (handler) => {
      exitHandler = handler;
      return unlistenExit;
    });
  });

  it("表示したら、端末を開いてシェルを起動する", async () => {
    const { container } = render(<TerminalView />);
    await act(async () => {});
    expect(mocks.terminal.open).toHaveBeenCalledWith(
      container.querySelector(".terminal-view"),
    );
    expect(mocks.fit).toHaveBeenCalled();
    expect(mocks.api.startPty).toHaveBeenCalledWith(24, 80);
  });

  it("キー入力を疑似端末へ送る", async () => {
    render(<TerminalView />);
    await act(async () => {});
    dataHandler("ls\r");
    expect(mocks.api.writePty).toHaveBeenCalledWith("ls\r");
  });

  it("疑似端末の出力と終了を端末に書く", async () => {
    render(<TerminalView />);
    await act(async () => {});
    outputHandler("hello");
    expect(mocks.terminal.write).toHaveBeenCalledWith("hello");
    exitHandler();
    expect(mocks.terminal.write).toHaveBeenLastCalledWith(
      expect.stringContaining("終了"),
    );
  });

  it("大きさが変わったら、端末に合わせて疑似端末の大きさを変える", async () => {
    render(<TerminalView />);
    await act(async () => {});
    mocks.fit.mockClear();
    resizeCallback();
    expect(mocks.fit).toHaveBeenCalledOnce();
    expect(mocks.api.resizePty).toHaveBeenCalledWith(24, 80);
  });

  it("消えるときに、後始末をして疑似端末を終了する", async () => {
    const { unmount } = render(<TerminalView />);
    await act(async () => {});
    unmount();
    expect(disconnect).toHaveBeenCalled();
    expect(mocks.inputDispose).toHaveBeenCalled();
    expect(unlistenOutput).toHaveBeenCalled();
    expect(unlistenExit).toHaveBeenCalled();
    expect(mocks.api.stopPty).toHaveBeenCalled();
    expect(mocks.terminal.dispose).toHaveBeenCalled();
  });

  it("受け取りの登録が終わる前に消えたら、登録を解除する", async () => {
    const { unmount } = render(<TerminalView />);
    unmount();
    await act(async () => {});
    expect(unlistenOutput).toHaveBeenCalled();
    expect(unlistenExit).toHaveBeenCalled();
  });

  it("起動に失敗したら、端末に理由を書く", async () => {
    mocks.api.startPty.mockRejectedValue("no shell");
    render(<TerminalView />);
    await act(async () => {});
    expect(mocks.terminal.write).toHaveBeenCalledWith(
      expect.stringContaining("no shell"),
    );
  });

  it("書き込み、サイズ変更、終了の失敗は、画面に出さず記録だけにする", async () => {
    mocks.api.writePty.mockRejectedValue("w");
    mocks.api.resizePty.mockRejectedValue("r");
    mocks.api.stopPty.mockRejectedValue("s");
    const { unmount } = render(<TerminalView />);
    await act(async () => {});
    dataHandler("x");
    resizeCallback();
    unmount();
    await act(async () => {});
    expect(mocks.terminal.write).not.toHaveBeenCalled();
  });
});
