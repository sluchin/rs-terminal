import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  close,
  getName,
  getVersion,
  invoke,
  listen,
  readText,
  save,
  writeText,
} = vi.hoisted(() => ({
  close: vi.fn(),
  getName: vi.fn(),
  getVersion: vi.fn(),
  invoke: vi.fn(),
  listen: vi.fn(),
  readText: vi.fn(),
  save: vi.fn(),
  writeText: vi.fn(),
}));
const { emit, emitTo } = vi.hoisted(() => ({
  emit: vi.fn(),
  emitTo: vi.fn(),
}));
const getBundleType = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/app", () => ({ getBundleType, getName, getVersion }));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("@tauri-apps/api/event", () => ({ emit, emitTo, listen }));
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    close,
    label: "w2",
    listen,
    isDecorated: () => Promise.resolve(false),
    minimize: () => Promise.resolve("minimized"),
    toggleMaximize: () => Promise.resolve("maximized"),
  }),
}));
vi.mock("@tauri-apps/plugin-dialog", () => ({ save }));
vi.mock("@tauri-apps/plugin-clipboard-manager", () => ({
  readText,
  writeText,
}));

import {
  canInstallUpdate,
  chooseLogFile,
  downloadUpdate,
  isLogging,
  startLog,
  stopLog,
  getAppInfo,
  loadConfig,
  loadPasteHistory,
  addPasteHistory,
  clearPasteHistory,
  removePasteHistory,
  recordPasteHistory,
  pasteRecording,
  openHistoryWindow,
  importPasteHistory,
  skipPasteHistory,
  onHistoryChanged,
  onHistoryPaste,
  pasteToWindow,
  isDecorated,
  minimizeWindow,
  toggleMaximizeWindow,
  setPasteRecording,
  newWindow,
  windowLabel,
  onAboutRequested,
  onLogFailed,
  logFrontendMessage,
  onPtyExit,
  listAdminShells,
  listShells,
  openAdminWindow,
  onPtyOutput,
  quitApp,
  readClipboard,
  resizePty,
  startPty,
  stopPty,
  writeClipboard,
  writePty,
} from "@/services/tauriApi";

describe("tauriApi", () => {
  beforeEach(() => {
    invoke.mockReset().mockResolvedValue(undefined);
    listen.mockReset();
  });

  it("logFrontendMessage は log_frontend_message を呼ぶ", async () => {
    const entries = [
      { level: "info" as const, time: 1, name: "", message: "m" },
    ];
    await logFrontendMessage(entries);
    expect(invoke).toHaveBeenCalledWith("log_frontend_message", { entries });
  });

  it("履歴のウィンドウを開き、取り込みと除外をする", async () => {
    await openHistoryWindow("t");
    expect(invoke).toHaveBeenCalledWith("open_history", { title: "t" });
    await importPasteHistory("a", true);
    expect(invoke).toHaveBeenCalledWith("import_paste_history", {
      text: "a",
      save: true,
    });
    expect(emit).toHaveBeenCalledWith("paste-history-changed");
    await skipPasteHistory("b", true);
    expect(invoke).toHaveBeenCalledWith("skip_paste_history", {
      text: "b",
      save: true,
    });
  });

  it("履歴のウィンドウと、イベントでやり取りする", async () => {
    listen.mockImplementation((_, handler) => {
      handler({ payload: "text" });
      return Promise.resolve(() => {});
    });
    const changed = vi.fn();
    const pasted = vi.fn();
    await onHistoryChanged(changed);
    await onHistoryPaste(pasted);
    expect(changed).toHaveBeenCalledWith();
    expect(pasted).toHaveBeenCalledWith("text");
    await pasteToWindow("w2", "x");
    expect(emitTo).toHaveBeenCalledWith("w2", "history-paste", "x");
  });

  it("ウィンドウの枠の有無と、最小化、最大化は、現在のウィンドウに頼む", async () => {
    expect(await isDecorated()).toBe(false);
    await expect(minimizeWindow()).resolves.toBe("minimized");
    await expect(toggleMaximizeWindow()).resolves.toBe("maximized");
  });

  it("quitApp はウィンドウを閉じる", async () => {
    close.mockResolvedValue(undefined);
    await quitApp();
    expect(close).toHaveBeenCalledOnce();
  });

  it("writeClipboard はクリップボードへ書く", async () => {
    writeText.mockResolvedValue(undefined);
    await writeClipboard("abc");
    expect(writeText).toHaveBeenCalledWith("abc");
  });

  it("readClipboard はクリップボードを読む", async () => {
    readText.mockResolvedValue("pasted");
    expect(await readClipboard()).toBe("pasted");
  });

  it("loadConfig は load_config を呼んで、結果を返す", async () => {
    const result = { config: { fontSize: 14 }, error: null };
    invoke.mockResolvedValue(result);
    expect(await loadConfig()).toBe(result);
    expect(invoke).toHaveBeenCalledWith("load_config");
  });

  it("クリップボードの履歴は、バックエンドのコマンドで読み書きする", async () => {
    invoke.mockResolvedValue(["a"]);
    expect(await loadPasteHistory(true)).toEqual(["a"]);
    expect(invoke).toHaveBeenCalledWith("load_paste_history", { save: true });
    await addPasteHistory("b", false);
    expect(invoke).toHaveBeenCalledWith("add_paste_history", {
      text: "b",
      save: false,
    });
    await clearPasteHistory(true);
    expect(invoke).toHaveBeenCalledWith("clear_paste_history", { save: true });
    await removePasteHistory(["a"], true);
    expect(invoke).toHaveBeenCalledWith("remove_paste_history", {
      texts: ["a"],
      save: true,
    });
    await recordPasteHistory("c", true);
    expect(invoke).toHaveBeenCalledWith("record_paste_history", {
      text: "c",
      save: true,
    });
    await setPasteRecording(false);
    expect(invoke).toHaveBeenCalledWith("set_paste_recording", {
      recording: false,
    });
    invoke.mockResolvedValue(true);
    expect(await pasteRecording()).toBe(true);
    expect(invoke).toHaveBeenCalledWith("paste_recording");
  });

  it("startPty はシェルを渡せる", async () => {
    await startPty(3, 24, 80, "git-bash");
    expect(invoke).toHaveBeenCalledWith("start_pty", {
      id: 3,
      rows: 24,
      cols: 80,
      shell: "git-bash",
    });
  });

  it("listShells は list_shells を呼んで、結果を返す", async () => {
    const list = [{ value: "cmd.exe", label: "cmd.exe" }];
    invoke.mockResolvedValue(list);
    expect(await listShells()).toBe(list);
    expect(invoke).toHaveBeenCalledWith("list_shells");
  });

  it("listAdminShells は list_admin_shells を呼んで、結果を返す", async () => {
    const list = [{ value: "cmd.exe", label: "cmd.exe" }];
    invoke.mockResolvedValue(list);
    expect(await listAdminShells()).toBe(list);
    expect(invoke).toHaveBeenCalledWith("list_admin_shells");
  });

  it("openAdminWindow は open_admin_window をシェルつきで呼んで、結果を返す", async () => {
    invoke.mockResolvedValue(true);
    expect(await openAdminWindow("cmd.exe")).toBe(true);
    expect(invoke).toHaveBeenCalledWith("open_admin_window", {
      shell: "cmd.exe",
    });
  });

  it("startPty は start_pty を ID と行数と桁数つきで呼ぶ", async () => {
    await startPty(3, 24, 80);
    expect(invoke).toHaveBeenCalledWith("start_pty", {
      id: 3,
      rows: 24,
      cols: 80,
      shell: null,
    });
  });

  it("writePty は write_pty を呼ぶ", async () => {
    await writePty(3, "ls\r");
    expect(invoke).toHaveBeenCalledWith("write_pty", { id: 3, data: "ls\r" });
  });

  it("resizePty は resize_pty を呼ぶ", async () => {
    await resizePty(3, 30, 100);
    expect(invoke).toHaveBeenCalledWith("resize_pty", {
      id: 3,
      rows: 30,
      cols: 100,
    });
  });

  it("stopPty は stop_pty を呼ぶ", async () => {
    await stopPty(3);
    expect(invoke).toHaveBeenCalledWith("stop_pty", { id: 3 });
  });

  it("chooseLogFile は、保存の画面で選んだ場所を返す。取りやめたら null", async () => {
    save.mockResolvedValueOnce("/tmp/a.log");
    expect(await chooseLogFile("x.log")).toBe("/tmp/a.log");
    expect(save).toHaveBeenCalledWith({
      defaultPath: "x.log",
      filters: [{ name: "ログ", extensions: ["log", "txt"] }],
    });
    save.mockResolvedValueOnce(null);
    expect(await chooseLogFile("x.log")).toBeNull();
  });

  it("startLog と stopLog と isLogging は、バックエンドのコマンドを呼ぶ", async () => {
    await startLog(3, "/tmp/a.log");
    expect(invoke).toHaveBeenCalledWith("start_log", {
      id: 3,
      path: "/tmp/a.log",
    });
    await stopLog(3);
    expect(invoke).toHaveBeenCalledWith("stop_log", { id: 3 });
    invoke.mockResolvedValueOnce(true);
    expect(await isLogging(3)).toBe(true);
    expect(invoke).toHaveBeenCalledWith("is_logging", { id: 3 });
  });

  it("onPtyOutput は、自分の ID の出力だけを渡す", async () => {
    const unlisten = vi.fn();
    listen.mockResolvedValue(unlisten);
    const handler = vi.fn();
    expect(await onPtyOutput(3, handler)).toBe(unlisten);
    expect(listen.mock.calls[0][0]).toBe("pty-output");
    listen.mock.calls[0][1]({ payload: { id: 4, data: "other" } });
    expect(handler).not.toHaveBeenCalled();
    listen.mock.calls[0][1]({ payload: { id: 3, data: "hello" } });
    expect(handler).toHaveBeenCalledWith("hello");
  });

  it("newWindow は、new_window を呼ぶ", async () => {
    await newWindow();
    expect(invoke).toHaveBeenCalledWith("new_window");
  });

  it("windowLabel は、このウィンドウの名前を返す", () => {
    expect(windowLabel()).toBe("w2");
  });

  it("canInstallUpdate は、パッケージから入れたアプリだけ true を返す", async () => {
    getBundleType.mockResolvedValue("deb");
    await expect(canInstallUpdate()).resolves.toBe(true);
    getBundleType.mockResolvedValue(null);
    await expect(canInstallUpdate()).resolves.toBe(false);
  });

  it("downloadUpdate は、download_update を呼ぶ", async () => {
    invoke.mockResolvedValue(null);
    await downloadUpdate();
    expect(invoke).toHaveBeenCalledWith("download_update");
  });

  it("getAppInfo は、名前とバージョンを返す", async () => {
    getName.mockResolvedValue("rsterminal");
    getVersion.mockResolvedValue("0.1.0");
    await expect(getAppInfo()).resolves.toEqual({
      name: "rsterminal",
      version: "0.1.0",
    });
  });

  it("onAboutRequested は、このウィンドウの menu-about のイベントで、引数なしで呼ぶ", async () => {
    const unlisten = vi.fn();
    listen.mockResolvedValue(unlisten);
    const handler = vi.fn();
    await expect(onAboutRequested(handler)).resolves.toBe(unlisten);
    expect(listen.mock.calls[0][0]).toBe("menu-about");
    listen.mock.calls[0][1]({ payload: null });
    expect(handler).toHaveBeenCalledOnce();
    expect(handler).toHaveBeenCalledWith();
  });

  it("onPtyExit は、自分の ID の終了だけを渡す", async () => {
    listen.mockResolvedValue(vi.fn());
    const handler = vi.fn();
    await onPtyExit(3, handler);
    expect(listen.mock.calls[0][0]).toBe("pty-exit");
    listen.mock.calls[0][1]({ payload: { id: 4 } });
    expect(handler).not.toHaveBeenCalled();
    listen.mock.calls[0][1]({ payload: { id: 3 } });
    expect(handler).toHaveBeenCalledOnce();
  });

  it("onLogFailed は, ID と理由を渡す", async () => {
    listen.mockResolvedValue(vi.fn());
    const handler = vi.fn();
    await onLogFailed(handler);
    expect(listen.mock.calls[0][0]).toBe("log-failed");
    listen.mock.calls[0][1]({ payload: { id: 3, message: "disk full" } });
    expect(handler).toHaveBeenCalledWith(3, "disk full");
  });
});
