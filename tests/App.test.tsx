import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const handles = vi.hoisted(() => ({
  /** false なら, 端末は処理を登録しない. */
  register: true,
  find: vi.fn(),
  copy: vi.fn(),
  paste: vi.fn(),
  pasteText: vi.fn(),
  selectAll: vi.fn(),
  hasSelection: vi.fn(),
  clearSelection: vi.fn(),
  reset: vi.fn(),
  resetAndClear: vi.fn(),
  focus: vi.fn(),
}));

vi.mock("@/components/TerminalView", async () => {
  const { useContext, useEffect } = await import("react");
  const { PaneRegistryContext } = await import("@/paneRegistry");
  const MockTerminalView = ({
    id,
    active,
    onExit,
    onTitle,
  }: {
    id: number;
    active: boolean;
    onExit: () => void;
    onTitle: (title: string) => void;
  }) => {
    const registry = useContext(PaneRegistryContext);
    useEffect(() => {
      // 選んでいる画面だけが, 処理を持つ (どの画面に届いたかを, 見分けるため)
      if (!active || !handles.register) return;
      registry?.set(id, {
        find: () => handles.find(id),
        copy: async () => handles.copy(id),
        paste: async () => handles.paste(id),
        pasteText: (text) => handles.pasteText(id, text),
        selectAll: () => handles.selectAll(id),
        hasSelection: () => handles.hasSelection(id),
        clearSelection: () => handles.clearSelection(id),
        reset: () => handles.reset(id),
        resetAndClear: () => handles.resetAndClear(id),
        focus: () => handles.focus(id),
      });
      return () => {
        registry?.delete(id);
      };
    }, [registry, id, active]);
    return (
      <button
        data-testid={`term-${id}`}
        data-active={active}
        onClick={onExit}
        onDoubleClick={() => onTitle(`title-${id}`)}
      />
    );
  };
  return { default: MockTerminalView };
});

vi.mock("@/services/tauriApi", () => ({
  canInstallUpdate: () => Promise.resolve(false),
  downloadUpdate: vi.fn(),
  chooseLogFile: vi.fn(),
  isLogging: vi.fn(),
  startLog: vi.fn(),
  stopLog: vi.fn(),
  getAppInfo: vi.fn(),
  onAboutRequested: vi.fn(),
  listAdminShells: vi.fn(),
  listShells: vi.fn(),
  openAdminWindow: vi.fn(),
  loadConfig: vi.fn(),
  newWindow: vi.fn(),
  quitApp: vi.fn(),
  readClipboard: vi.fn(),
  windowLabel: vi.fn(),
  isDecorated: vi.fn(),
  minimizeWindow: vi.fn(),
  toggleMaximizeWindow: vi.fn(),
  importPasteHistory: vi.fn(),
  openHistoryWindow: vi.fn(),
  onHistoryPaste: vi.fn(),
  onLogFailed: vi.fn(),
}));

import App from "@/App";
import {
  chooseLogFile,
  isLogging,
  startLog,
  stopLog,
  getAppInfo,
  listAdminShells,
  listShells,
  openAdminWindow,
  loadConfig,
  newWindow,
  onAboutRequested,
  quitApp,
  readClipboard,
  windowLabel,
  isDecorated,
  importPasteHistory,
  openHistoryWindow,
  onHistoryPaste,
  onLogFailed,
  type Config,
  type Keybindings,
} from "@/services/tauriApi";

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
  pasteHistory: "Mod+Shift+H",
  selectAll: "Mod+Shift+A",
};

const config: Config = {
  fontFamily: "monospace",
  fontSize: 14,
  scrollback: 10000,
  background: "#181a20",
  foreground: "#e6e6e6",
  shell: null,
  shellArgs: [],
  cwd: null,
  logAppend: true,
  logPlain: true,
  logTimestamp: false,
  copyOnSelect: true,
  rightClickPaste: true,
  savePasteHistory: true,
  pasteHistoryDefaults: [],
  imeWorkaround: true,
  checkForUpdates: true,
  keybindings: DEFAULT_KEYBINDINGS,
};

/** 設定を読み込ませて, 画面を表示する. */
async function renderApp(
  error: string | null = null,
  keybindings: Partial<Keybindings> = {},
): Promise<void> {
  vi.mocked(loadConfig).mockResolvedValue({
    config: {
      ...config,
      keybindings: { ...DEFAULT_KEYBINDINGS, ...keybindings },
    },
    error,
  });
  render(<App />);
  await act(async () => {});
}

/** 端末の ID (テスト用の部品の data-testid から). */
const paneId = (el: HTMLElement) =>
  Number((el.dataset.testid as string).replace("term-", ""));
const terms = () => screen.getAllByTestId(/^term-/);
const ctrlShift = (code: string) =>
  fireEvent.keyDown(window, { code, ctrlKey: true, shiftKey: true });

let aboutHandler: () => void;
let logFailed: (id: number, message: string) => void;
const unlistenLog = vi.fn();
const unlistenAbout = vi.fn();

describe("App", () => {
  beforeEach(() => {
    handles.register = true;
    vi.clearAllMocks();
    vi.mocked(listShells).mockResolvedValue([]);
    vi.mocked(listAdminShells).mockResolvedValue([]);
    vi.mocked(openAdminWindow).mockResolvedValue(true);
    vi.mocked(onHistoryPaste).mockResolvedValue(() => {});
    vi.mocked(onLogFailed).mockImplementation(async (handler) => {
      logFailed = handler;
      return unlistenLog;
    });
    vi.mocked(isDecorated).mockResolvedValue(true);
    vi.mocked(readClipboard).mockResolvedValue("");
    vi.mocked(importPasteHistory).mockResolvedValue(undefined);
    vi.mocked(windowLabel).mockReturnValue("main");
    vi.mocked(newWindow).mockResolvedValue(undefined);
    vi.mocked(isLogging).mockResolvedValue(false);
    vi.mocked(startLog).mockResolvedValue(undefined);
    vi.mocked(stopLog).mockResolvedValue(undefined);
    vi.mocked(onAboutRequested).mockImplementation(async (handler) => {
      aboutHandler = handler;
      return unlistenAbout;
    });
  });

  it("メニューの「〜について」が選ばれたら、名前とバージョンのダイアログを出し、閉じられる", async () => {
    vi.mocked(getAppInfo).mockResolvedValue({
      name: "rsterminal",
      version: "0.1.0",
    });
    await renderApp();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await act(async () => aboutHandler());
    expect(
      screen.getByRole("dialog", { name: "rsterminal について" }),
    ).toBeInTheDocument();
    expect(screen.getByText("0.1.0")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("「≡」のメニューの「〜について」で、ダイアログを出す", async () => {
    vi.mocked(getAppInfo).mockResolvedValue({
      name: "rsterminal",
      version: "0.3.0",
    });
    await renderApp();
    fireEvent.click(screen.getByRole("button", { name: "メニュー" }));
    fireEvent.click(
      screen.getByRole("menuitem", { name: "rsterminal について" }),
    );
    await act(async () => {});
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("0.3.0")).toBeInTheDocument();
  });

  it("「≡」のメニューの「ログを開始」で、保存の画面で選んだファイルへ、選んでいる画面の記録を始める", async () => {
    vi.mocked(chooseLogFile).mockResolvedValue("/tmp/a.log");
    await renderApp();
    fireEvent.click(screen.getByRole("button", { name: "メニュー" }));
    await act(async () => {});
    fireEvent.click(screen.getByRole("menuitem", { name: "ログを開始" }));
    await act(async () => {});
    expect(vi.mocked(chooseLogFile).mock.calls[0][0]).toMatch(
      /^rsterminal-\d{8}-\d{6}\.log$/,
    );
    // 最初のタブの最初の画面の ID は 2
    expect(startLog).toHaveBeenCalledWith(2, "/tmp/a.log");
    // 記録中は, メニューが「ログを停止」になる
    fireEvent.click(screen.getByRole("button", { name: "メニュー" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "ログを停止" }));
    await act(async () => {});
    expect(stopLog).toHaveBeenCalledWith(2);
  });

  it("記録を書けずに止まったら、このウィンドウの画面のときだけ、理由を出す", async () => {
    await renderApp();
    // ほかのウィンドウの画面
    await act(async () => logFailed(999999, "disk full"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await act(async () => logFailed(paneId(terms()[0]), "disk full"));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "ログを記録できない: disk full",
    );
    cleanup();
    await act(async () => {});
    expect(unlistenLog).toHaveBeenCalled();
  });

  it("保存の画面を取りやめたら、記録を始めない", async () => {
    vi.mocked(chooseLogFile).mockResolvedValue(null);
    await renderApp();
    fireEvent.click(screen.getByRole("button", { name: "メニュー" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "ログを開始" }));
    await act(async () => {});
    expect(startLog).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("メニューを開くとき、記録中なら「ログを停止」を出す。調べられなくても、使える", async () => {
    vi.mocked(isLogging).mockResolvedValueOnce(true);
    await renderApp();
    fireEvent.click(screen.getByRole("button", { name: "メニュー" }));
    await act(async () => {});
    expect(
      screen.getByRole("menuitem", { name: "ログを停止" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "メニュー" }));

    vi.mocked(isLogging).mockRejectedValueOnce(new Error("x"));
    fireEvent.click(screen.getByRole("button", { name: "メニュー" }));
    await act(async () => {});
    expect(
      screen.getByRole("menuitem", { name: "ログを停止" }),
    ).toBeInTheDocument();
  });

  it("記録を始められなかったら、理由を上に出し、閉じられる", async () => {
    vi.mocked(chooseLogFile).mockResolvedValue("/x/a.log");
    vi.mocked(startLog).mockRejectedValue("ログのファイルを開けない");
    await renderApp();
    fireEvent.click(screen.getByRole("button", { name: "メニュー" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "ログを開始" }));
    await act(async () => {});
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(
      "ログを記録できない: ログのファイルを開けない",
    );
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("「≡」のメニューの「新しいタブ」で、タブを足す", async () => {
    await renderApp();
    expect(screen.getAllByRole("tab")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "メニュー" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "新しいタブ" }));
    expect(screen.getAllByRole("tab")).toHaveLength(2);
  });

  it("「≡」のメニューの「更新を確認」で、今すぐ調べ直す頼みを増やす", async () => {
    await renderApp();
    fireEvent.click(screen.getByRole("button", { name: "メニュー" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "更新を確認" }));
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "メニュー" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "更新を確認" }));
    await act(async () => {});
  });

  it("「≡」のメニューの「新しいウィンドウ」で、新しいウィンドウを開く。失敗しても、画面は使える", async () => {
    await renderApp();
    fireEvent.click(screen.getByRole("button", { name: "メニュー" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "新しいウィンドウ" }));
    expect(newWindow).toHaveBeenCalledOnce();

    vi.mocked(newWindow).mockRejectedValue(new Error("denied"));
    fireEvent.click(screen.getByRole("button", { name: "メニュー" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "新しいウィンドウ" }));
    await act(async () => {});
    expect(newWindow).toHaveBeenCalledTimes(2);
    expect(terms()).toHaveLength(1);
  });

  it("新しいウィンドウでは、疑似端末の ID を、ウィンドウごとの範囲から振る", async () => {
    vi.mocked(windowLabel).mockReturnValue("w3");
    await renderApp();
    expect(paneId(terms()[0])).toBe(2 * 1_000_000 + 2);
  });

  it("名前とバージョンを読めなくても、ダイアログは出さず、画面は使える", async () => {
    vi.mocked(getAppInfo).mockRejectedValue(new Error("no info"));
    await renderApp();
    await act(async () => aboutHandler());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(terms()).toHaveLength(1);
  });

  it("消えるときに、メニューの通知の受け取りをやめる", async () => {
    const { unmount } = render(<App />);
    vi.mocked(loadConfig).mockReturnValue(new Promise(() => {}));
    await act(async () => {});
    unmount();
    await act(async () => {});
    expect(unlistenAbout).toHaveBeenCalled();
  });

  it("設定を読み込むまでは、何も表示しない", () => {
    vi.mocked(loadConfig).mockReturnValue(new Promise(() => {}));
    const { container } = render(<App />);
    expect(container).toBeEmptyDOMElement();
  });

  it("読み込んだ背景の色を、画面に使う", async () => {
    await renderApp();
    expect(document.querySelector(".app")).toHaveStyle({
      background: "#181a20",
    });
  });

  it("設定を読めなかった理由を表示して、閉じられる", async () => {
    await renderApp("設定ファイルの書式が正しくない");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "設定ファイルの書式が正しくない",
    );
    fireEvent.click(screen.getByText("閉じる"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  describe("ウィンドウに戻ったときの、設定の読み直し", () => {
    const focusWith = async (
      next: Partial<Config>,
      error: string | null = null,
    ) => {
      vi.mocked(loadConfig).mockResolvedValue({
        config: { ...config, keybindings: DEFAULT_KEYBINDINGS, ...next },
        error,
      });
      await act(async () => {
        window.dispatchEvent(new Event("focus"));
      });
    };

    it("設定が変わっていたら、反映する", async () => {
      await renderApp();
      await focusWith({ background: "#000000" });
      expect(document.querySelector(".app")).toHaveStyle({
        background: "#000000",
      });
    });

    it("最初の読み込みが終わる前に戻ったら、その結果を使う", async () => {
      vi.mocked(loadConfig).mockReturnValue(new Promise(() => {}));
      render(<App />);
      await focusWith({ background: "#123456" });
      expect(document.querySelector(".app")).toHaveStyle({
        background: "#123456",
      });
    });

    it("変わっていなければ、何も変えない", async () => {
      await renderApp();
      const before = terms().length;
      await focusWith({});
      expect(terms()).toHaveLength(before);
      expect(document.querySelector(".app")).toHaveStyle({
        background: "#181a20",
      });
    });

    it("読めなかったときは、使っていた設定のまま、理由を表示する", async () => {
      await renderApp();
      await focusWith(
        { background: "#000000" },
        "設定ファイルの書式が正しくない",
      );
      expect(screen.getByRole("alert")).toHaveTextContent(
        "設定ファイルの書式が正しくない",
      );
      expect(document.querySelector(".app")).toHaveStyle({
        background: "#181a20",
      });
    });

    it("閉じた理由と違う理由なら、また表示する", async () => {
      await renderApp("理由 1");
      fireEvent.click(screen.getByText("閉じる"));
      await focusWith({}, "理由 2");
      expect(screen.getByRole("alert")).toHaveTextContent("理由 2");
    });

    it("読み直しに失敗しても、画面はそのまま", async () => {
      await renderApp();
      vi.mocked(loadConfig).mockRejectedValue("boom");
      await act(async () => {
        window.dispatchEvent(new Event("focus"));
      });
      expect(terms()).toHaveLength(1);
    });

    it("消えたあとは、フォーカスで読み直さない", async () => {
      vi.mocked(loadConfig).mockResolvedValue({ config, error: null });
      const { unmount } = render(<App />);
      await act(async () => {});
      unmount();
      vi.mocked(loadConfig).mockClear();
      window.dispatchEvent(new Event("focus"));
      expect(loadConfig).not.toHaveBeenCalled();
    });
  });

  it("読めたら、理由は表示しない", async () => {
    await renderApp();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("設定したキーの割り当てで、操作する", async () => {
    await renderApp(null, { newTab: "Alt+N" });
    fireEvent.keyDown(window, { code: "KeyN", altKey: true });
    expect(screen.getAllByRole("tab")).toHaveLength(2);
    // 置き換えた古い割り当ては, 効かない
    ctrlShift("KeyT");
    expect(screen.getAllByRole("tab")).toHaveLength(2);
  });

  it("解釈できないキーの割り当ては、理由を表示する", async () => {
    await renderApp(null, { newTab: "Mod+Foo" });
    expect(screen.getByRole("alert")).toHaveTextContent("newTab");
    expect(screen.getByRole("alert")).toHaveTextContent("Foo");
  });

  it("設定の読み込みの理由と、キーの割り当ての理由を、まとめて表示する", async () => {
    await renderApp("設定ファイルの書式が正しくない", { newTab: "Mod+Foo" });
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("設定ファイルの書式が正しくない");
    expect(alert).toHaveTextContent("newTab");
  });

  it("検索、コピー、貼り付けのキーは、選んでいる画面へ届ける", async () => {
    await renderApp();
    const id = paneId(terms()[0]);
    ctrlShift("KeyF");
    ctrlShift("KeyC");
    ctrlShift("KeyV");
    expect(handles.find).toHaveBeenCalledWith(id);
    expect(handles.copy).toHaveBeenCalledWith(id);
    expect(handles.paste).toHaveBeenCalledWith(id);
  });

  it("タブの右クリックの操作は、そのタブの画面に届ける", async () => {
    await renderApp();
    const id = paneId(terms()[0]);
    const choose = async (name: RegExp) => {
      fireEvent.contextMenu(screen.getAllByRole("tab")[0]);
      fireEvent.click(screen.getByRole("menuitem", { name }));
      await act(async () => {});
    };
    handles.hasSelection.mockReturnValue(true);
    await choose(/^検索/);
    expect(handles.find).toHaveBeenCalledWith(id);
    expect(handles.focus).not.toHaveBeenCalled();
    await choose(/^コピー/);
    await choose(/^貼り付け/);
    await choose(/^すべて選択/);
    await choose(/^選択解除/);
    await choose(/^リセット$/);
    await choose(/^リセットしてクリア/);
    for (const handle of [
      handles.copy,
      handles.paste,
      handles.selectAll,
      handles.clearSelection,
      handles.reset,
      handles.resetAndClear,
    ]) {
      expect(handle).toHaveBeenCalledWith(id);
    }
    expect(handles.focus).toHaveBeenCalledWith(id);
  });

  it("タブの右クリックで、ピン留めと解除ができる", async () => {
    await renderApp();
    const pin = async (name: string) => {
      fireEvent.contextMenu(screen.getAllByRole("tab")[0]);
      fireEvent.click(screen.getByRole("menuitem", { name }));
      await act(async () => {});
    };
    await pin("タブをピン留め");
    expect(screen.getByRole("img", { name: "ピン留め" })).toBeInTheDocument();
    await pin("ピン留めを外す");
    expect(screen.queryByRole("img", { name: "ピン留め" })).toBeNull();
  });

  it("画面を分けたら、新しく選んだ画面へ届ける", async () => {
    await renderApp();
    ctrlShift("KeyE");
    ctrlShift("KeyF");
    expect(handles.find).toHaveBeenLastCalledWith(paneId(terms()[1]));
  });

  it("処理を登録していない画面には、何も届けない", async () => {
    handles.register = false;
    await renderApp();
    ctrlShift("KeyF");
    expect(handles.find).not.toHaveBeenCalled();
  });

  it("設定の読み込みが失敗したら、その旨を表示する", async () => {
    vi.mocked(loadConfig).mockRejectedValue("boom");
    render(<App />);
    await act(async () => {});
    expect(screen.getByRole("alert")).toHaveTextContent("boom");
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("最初は、タブが 1 つで、端末が 1 つ", async () => {
    await renderApp();
    expect(screen.getAllByRole("tab")).toHaveLength(1);
    expect(terms()).toHaveLength(1);
  });

  it("+ で、タブを足す。見えていないタブの端末も残す", async () => {
    await renderApp();
    fireEvent.click(screen.getByLabelText("新しいタブ"));
    expect(screen.getAllByRole("tab")).toHaveLength(2);
    expect(terms()).toHaveLength(2);
    expect(document.querySelectorAll(".tab-panel-active")).toHaveLength(1);
  });

  it("タブを選ぶと、そのタブが見える", async () => {
    await renderApp();
    fireEvent.click(screen.getByLabelText("新しいタブ"));
    fireEvent.click(screen.getAllByText("ターミナル")[0]);
    const panels = document.querySelectorAll(".tab-panel");
    expect(panels[0]).toHaveClass("tab-panel-active");
  });

  it("× で、タブを閉じる", async () => {
    await renderApp();
    fireEvent.click(screen.getByLabelText("新しいタブ"));
    fireEvent.click(screen.getAllByLabelText("ターミナル を閉じる")[0]);
    expect(screen.getAllByRole("tab")).toHaveLength(1);
  });

  it("端末が終了したら、その画面を閉じる", async () => {
    await renderApp();
    ctrlShift("KeyE");
    expect(terms()).toHaveLength(2);
    fireEvent.click(terms()[1]);
    expect(terms()).toHaveLength(1);
  });

  it("タブを右クリックして、シェルを選ぶと、そのシェルの新しいタブを作る", async () => {
    vi.mocked(listShells).mockResolvedValue([
      { value: "cmd.exe", label: "cmd.exe" },
      { value: "git-bash", label: "Git Bash" },
    ]);
    await renderApp();
    fireEvent.contextMenu(screen.getAllByText("ターミナル")[0]);
    fireEvent.click(screen.getByText("Git Bash で新しいタブ"));
    expect(screen.getAllByRole("tab")).toHaveLength(2);
    expect(screen.getAllByRole("tab")[1]).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("管理者として開く。やめたときは何も出さず、失敗したら理由を出して、閉じられる", async () => {
    const cmd = [{ value: "cmd.exe", label: "cmd.exe" }];
    vi.mocked(listShells).mockResolvedValue(cmd);
    vi.mocked(listAdminShells).mockResolvedValue(cmd);
    await renderApp();
    const open = async () => {
      fireEvent.contextMenu(screen.getAllByText("ターミナル")[0]);
      await act(async () => {
        fireEvent.click(screen.getByText("管理者として cmd.exe を開く"));
      });
    };
    vi.mocked(openAdminWindow).mockResolvedValue(false);
    await open();
    expect(openAdminWindow).toHaveBeenCalledWith("cmd.exe");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    // タブは増えない (別のウィンドウで開く)
    expect(screen.getAllByRole("tab")).toHaveLength(1);
    vi.mocked(openAdminWindow).mockRejectedValue("denied");
    await open();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "管理者として開けません: denied",
    );
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("管理者として開けるシェルの一覧を取れなくても、画面は使える", async () => {
    vi.mocked(listAdminShells).mockRejectedValue(new Error("no list"));
    await renderApp();
    expect(screen.getAllByRole("tab")).toHaveLength(1);
  });

  it("シェルの一覧を取れなくても、記録するだけで、画面は使える", async () => {
    vi.mocked(listShells).mockRejectedValue(new Error("no list"));
    await renderApp();
    expect(screen.getAllByRole("tab")).toHaveLength(1);
    fireEvent.contextMenu(screen.getAllByText("ターミナル")[0]);
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual([
      "検索Ctrl+Shift+F",
      "コピーCtrl+Shift+C",
      "貼り付けCtrl+Shift+V",
      "すべて選択Ctrl+Shift+A",
      "選択解除",
      "リセット",
      "リセットしてクリア",
      "タブをピン留め",
      "タイトルを設定",
      "他のタブを閉じる",
      "タブを閉じる",
    ]);
  });

  it("端末のタイトルが変わったら、そのタブの名前にする", async () => {
    await renderApp();
    expect(screen.getByRole("tab")).toHaveTextContent("ターミナル");
    // 最初のタブの画面の ID は 2.
    fireEvent.doubleClick(screen.getByTestId("term-2"));
    expect(screen.getByRole("tab")).toHaveTextContent("title-2");
  });

  it("「タイトルを設定」で付けた名前は、端末のタイトルより先に出す。空にすると、タイトルに戻る", async () => {
    await renderApp();
    fireEvent.doubleClick(screen.getByTestId("term-2"));
    fireEvent.contextMenu(screen.getByText("title-2"));
    fireEvent.click(screen.getByRole("menuitem", { name: "タイトルを設定" }));
    const input = screen.getByLabelText("タイトル");
    fireEvent.change(input, { target: { value: "作業" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByRole("tab")).toHaveTextContent("作業");
    fireEvent.contextMenu(screen.getByText("作業"));
    fireEvent.click(screen.getByRole("menuitem", { name: "タイトルを設定" }));
    const again = screen.getByLabelText("タイトル");
    fireEvent.change(again, { target: { value: "" } });
    fireEvent.keyDown(again, { key: "Enter" });
    expect(screen.getByRole("tab")).toHaveTextContent("title-2");
  });

  it("タブを右クリックして、「他のタブを閉じる」を選ぶと、そのタブだけを残す", async () => {
    await renderApp();
    for (let i = 0; i < 2; i++) {
      fireEvent.click(screen.getByLabelText("新しいタブ"));
    }
    fireEvent.contextMenu(screen.getAllByText("ターミナル")[1]);
    fireEvent.click(screen.getByRole("menuitem", { name: "他のタブを閉じる" }));
    expect(screen.getAllByRole("tab")).toHaveLength(1);
    expect(screen.getByRole("tab")).toHaveTextContent("ターミナル");
  });

  it("最後の 1 つの画面の端末が終了したら、ウィンドウを閉じて終了する", async () => {
    vi.mocked(quitApp).mockResolvedValue(undefined);
    await renderApp();
    fireEvent.click(terms()[0]);
    expect(quitApp).toHaveBeenCalledOnce();
    expect(terms()).toHaveLength(1);
  });

  it("タブが 2 つあれば、片方の端末が終了しても、終了しない", async () => {
    await renderApp();
    fireEvent.click(screen.getByLabelText("新しいタブ"));
    fireEvent.click(terms()[1]);
    expect(quitApp).not.toHaveBeenCalled();
    expect(screen.getAllByRole("tab")).toHaveLength(1);
  });

  it("ウィンドウを閉じられなかったら、記録するだけで、画面は残す", async () => {
    vi.mocked(quitApp).mockRejectedValue(new Error("denied"));
    await renderApp();
    fireEvent.click(terms()[0]);
    await vi.waitFor(() => expect(quitApp).toHaveBeenCalled());
    expect(terms()).toHaveLength(1);
  });

  it("画面を押すと、その画面を選ぶ", async () => {
    await renderApp();
    ctrlShift("KeyE");
    const before = terms();
    expect(before[1]).toHaveAttribute("data-active", "true");
    fireEvent.mouseDown(before[0].parentElement as HTMLElement);
    expect(terms()[0]).toHaveAttribute("data-active", "true");
  });

  it("キーで、タブと分割を操作する", async () => {
    await renderApp();
    ctrlShift("KeyT");
    expect(screen.getAllByRole("tab")).toHaveLength(2);
    ctrlShift("KeyO");
    expect(document.querySelector(".split-column")).not.toBeNull();
    ctrlShift("KeyW");
    expect(document.querySelector(".split-column")).toBeNull();
    fireEvent.keyDown(window, { code: "PageUp", ctrlKey: true });
    expect(document.querySelectorAll(".tab-panel")[0]).toHaveClass(
      "tab-panel-active",
    );
  });

  it("割り当てたキーは、端末へ渡さない", async () => {
    await renderApp();
    const event = new KeyboardEvent("keydown", {
      code: "KeyT",
      ctrlKey: true,
      shiftKey: true,
      cancelable: true,
    });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it("割り当てていないキーは、何もしない", async () => {
    await renderApp();
    const event = new KeyboardEvent("keydown", {
      code: "KeyA",
      cancelable: true,
    });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(screen.getAllByRole("tab")).toHaveLength(1);
  });

  it("境界をドラッグすると、割合が変わる", async () => {
    await renderApp();
    ctrlShift("KeyE");
    const split = document.querySelector(".split") as HTMLElement;
    vi.spyOn(split, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 1000,
      height: 500,
    } as DOMRect);
    fireEvent.mouseDown(screen.getByRole("separator"));
    fireEvent.mouseMove(window, { clientX: 300, clientY: 0 });
    fireEvent.mouseUp(window);
    const [first] = document.querySelectorAll(".split-child");
    expect(first).toHaveStyle({ flex: "0.3 1 0" });
  });

  it("タブをドラッグして並べ替える", async () => {
    await renderApp();
    fireEvent.click(screen.getByLabelText("新しいタブ"));
    const [first, second] = screen
      .getAllByRole("tab")
      .map((tab) => tab.parentElement as HTMLElement);
    first.getBoundingClientRect = () => ({ left: 0, right: 100 }) as DOMRect;
    second.getBoundingClientRect = () => ({ left: 100, right: 200 }) as DOMRect;
    fireEvent.mouseDown(second, { clientX: 150, button: 0 });
    fireEvent.mouseMove(window, { clientX: 50 });
    fireEvent.mouseUp(window);
    // 動かしたタブ (選んでいる方) が先頭になる.
    expect(screen.getAllByRole("tab")[0]).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("キーで、タブを動かす", async () => {
    await renderApp();
    ctrlShift("KeyT");
    ctrlShift("PageUp");
    expect(screen.getAllByRole("tab")[0]).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("OS の枠が無ければ、タブの列にウィンドウのボタンを出す", async () => {
    vi.mocked(isDecorated).mockResolvedValue(false);
    await renderApp();
    expect(screen.getByRole("main")).toHaveClass("app-frameless");
    expect(
      screen.getByRole("button", { name: "ウィンドウを閉じる" }),
    ).toBeInTheDocument();
  });

  it("枠の有無を調べられなければ、ボタンを出さない", async () => {
    vi.mocked(isDecorated).mockRejectedValue(new Error("no"));
    await renderApp();
    expect(
      screen.queryByRole("button", { name: "ウィンドウを閉じる" }),
    ).toBeNull();
  });

  describe("クリップボードの履歴", () => {
    let paste: (text: string) => void;
    const stop = vi.fn();

    beforeEach(() => {
      vi.mocked(openHistoryWindow).mockResolvedValue(undefined);
      vi.mocked(importPasteHistory).mockResolvedValue(undefined);
      vi.mocked(readClipboard).mockResolvedValue("now");
      vi.mocked(onHistoryPaste).mockImplementation((handler) => {
        paste = handler;
        return Promise.resolve(stop);
      });
    });

    it("キーと「≡」のメニューで、別のウィンドウに開く", async () => {
      await renderApp();
      fireEvent.keyDown(window, {
        code: "KeyH",
        ctrlKey: true,
        shiftKey: true,
      });
      expect(openHistoryWindow).toHaveBeenCalledWith("クリップボードの履歴");
      vi.mocked(openHistoryWindow).mockRejectedValue(new Error("no"));
      fireEvent.click(screen.getByRole("button", { name: "メニュー" }));
      fireEvent.click(
        screen.getByRole("menuitem", { name: "クリップボードの履歴" }),
      );
      await act(async () => {});
      expect(openHistoryWindow).toHaveBeenCalledTimes(2);
    });

    it("履歴のウィンドウで選んだ文字列を、選んでいる画面へ貼る", async () => {
      await renderApp();
      fireEvent.click(screen.getByLabelText("新しいタブ"));
      act(() => paste("chosen"));
      expect(handles.pasteText).toHaveBeenCalledWith(
        expect.any(Number),
        "chosen",
      );
    });

    it("画面を閉じたら、貼り付けの受け付けをやめる", async () => {
      await renderApp();
      cleanup();
      await act(async () => {});
      expect(stop).toHaveBeenCalled();
    });

    it("ウィンドウに戻ると、クリップボードを取り込む。失敗しても、例外にしない", async () => {
      await renderApp();
      fireEvent.focus(window);
      await act(async () => {});
      expect(importPasteHistory).toHaveBeenCalledWith("now", true);
      vi.mocked(readClipboard).mockRejectedValue(new Error("empty"));
      fireEvent.focus(window);
      await act(async () => {});
      expect(importPasteHistory).toHaveBeenCalledTimes(1);
    });
  });
});
