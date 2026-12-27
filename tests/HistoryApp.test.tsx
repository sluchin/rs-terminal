import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/services/tauriApi", () => ({
  addPasteHistory: vi.fn(),
  clearPasteHistory: vi.fn(),
  importPasteHistory: vi.fn(),
  isDecorated: vi.fn(),
  loadConfig: vi.fn(),
  loadPasteHistory: vi.fn(),
  onHistoryChanged: vi.fn(),
  pasteRecording: vi.fn(),
  pasteToWindow: vi.fn(),
  quitApp: vi.fn(),
  readClipboard: vi.fn(),
  removePasteHistory: vi.fn(),
  setPasteRecording: vi.fn(),
  skipPasteHistory: vi.fn(),
}));

import HistoryApp from "@/HistoryApp";
import {
  addPasteHistory,
  clearPasteHistory,
  importPasteHistory,
  isDecorated,
  loadConfig,
  loadPasteHistory,
  onHistoryChanged,
  pasteRecording,
  pasteToWindow,
  quitApp,
  readClipboard,
  removePasteHistory,
  setPasteRecording,
  skipPasteHistory,
  type ConfigResult,
} from "@/services/tauriApi";

const loaded = {
  config: {
    keybindings: Object.fromEntries(
      [
        "newTab",
        "closePane",
        "splitRow",
        "splitColumn",
        "nextTab",
        "prevTab",
        "moveTabNext",
        "moveTabPrev",
        "find",
        "copy",
        "pasteHistory",
        "selectAll",
      ]
        .map((name) => [name, ""])
        .concat([["paste", "Mod+Shift+V"]]),
    ),
    savePasteHistory: true,
    pasteHistoryDefaults: ["fixed"],
  },
  error: null,
} as unknown as ConfigResult;

/** 失敗してもよい呼び出し. */
const all = [
  addPasteHistory,
  clearPasteHistory,
  importPasteHistory,
  pasteToWindow,
  removePasteHistory,
  setPasteRecording,
  skipPasteHistory,
  quitApp,
];

describe("HistoryApp", () => {
  let entries: string[];
  let changed: () => void;
  const stop = vi.fn();

  const show = async () => {
    const view = render(<HistoryApp owner="w2" />);
    await act(async () => {});
    return view;
  };
  const click = async (name: string, role = "button") => {
    fireEvent.click(screen.getByRole(role, { name }));
    await act(async () => {});
  };
  const record = () => click("クリップボードを記録する", "checkbox");

  beforeEach(() => {
    vi.clearAllMocks();
    entries = ["old"];
    all.forEach((mock) => vi.mocked(mock).mockResolvedValue(undefined));
    vi.mocked(loadConfig).mockResolvedValue(loaded);
    vi.mocked(isDecorated).mockResolvedValue(true);
    vi.mocked(loadPasteHistory).mockImplementation(async () => [...entries]);
    vi.mocked(pasteRecording).mockResolvedValue(true);
    vi.mocked(readClipboard).mockResolvedValue("now");
    vi.mocked(onHistoryChanged).mockImplementation((handler) => {
      changed = handler;
      return Promise.resolve(stop);
    });
  });

  it("クリップボードを取り込んで一覧を出し、選んだ文字列を、元のウィンドウへ送る", async () => {
    const view = await show();
    expect(importPasteHistory).toHaveBeenCalledWith("now", true);
    await click("old");
    expect(pasteToWindow).toHaveBeenCalledWith("w2", "old");
    // 選んでも, ウィンドウは閉じない
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await click("閉じる");
    expect(quitApp).toHaveBeenCalled();
    view.unmount();
    await act(async () => {});
    expect(stop).toHaveBeenCalled();
  });

  it("ウィンドウに戻るか、ほかで履歴が変わると、一覧を読み直す", async () => {
    await show();
    entries = ["later", "old"];
    fireEvent.focus(window);
    await act(async () => {});
    expect(screen.getByRole("button", { name: "later" })).toBeInTheDocument();
    const input = screen.getByLabelText("追加する文字列");
    input.focus();
    // 変わっていなければ, 入力中のフォーカスを移さない
    await act(async () => changed());
    expect(input).toHaveFocus();
  });

  it("追加、選んだものの削除、全消去ができる", async () => {
    await show();
    fireEvent.change(screen.getByLabelText("追加する文字列"), {
      target: { value: "new" },
    });
    await click("追加");
    expect(addPasteHistory).toHaveBeenCalledWith("new", true);
    await click("old を選ぶ", "checkbox");
    await click("選択を削除");
    expect(removePasteHistory).toHaveBeenCalledWith(["old"], true);
    await click("全履歴を消去");
    expect(clearPasteHistory).toHaveBeenCalled();
  });

  it("入力欄には、設定の貼り付けのキーで貼れる", async () => {
    await show();
    const input = screen.getByLabelText("追加する文字列");
    fireEvent.keyDown(input, { code: "KeyV", ctrlKey: true, shiftKey: true });
    await act(async () => {});
    expect(input).toHaveValue("now");
  });

  it("記録を止められる。再開するときのクリップボードは、取り込まない", async () => {
    await show();
    await record();
    expect(setPasteRecording).toHaveBeenLastCalledWith(false);
    expect(skipPasteHistory).not.toHaveBeenCalled();
    await record();
    expect(skipPasteHistory).toHaveBeenCalledWith("now", true);
    expect(setPasteRecording).toHaveBeenLastCalledWith(true);
  });

  it("再開するときにクリップボードを読めなくても、再開する", async () => {
    vi.mocked(pasteRecording).mockResolvedValue(false);
    vi.mocked(readClipboard).mockRejectedValue(new Error("empty"));
    await show();
    await record();
    expect(setPasteRecording).toHaveBeenLastCalledWith(true);
  });

  it("戻るたびに設定を読み直してから、取り込む", async () => {
    await show();
    vi.mocked(loadConfig).mockResolvedValue({
      ...loaded,
      config: { ...loaded.config, savePasteHistory: false },
    });
    fireEvent.focus(window);
    await act(async () => {});
    expect(importPasteHistory).toHaveBeenLastCalledWith("now", false);
    // 読めなかったときは、使っていた設定のまま
    vi.mocked(loadConfig).mockResolvedValue({ ...loaded, error: "broken" });
    fireEvent.focus(window);
    await act(async () => {});
    expect(importPasteHistory).toHaveBeenLastCalledWith("now", false);
    // 読み込みに失敗しても、取り込みは続ける
    vi.mocked(importPasteHistory).mockClear();
    vi.mocked(loadConfig).mockRejectedValue(new Error("x"));
    fireEvent.focus(window);
    await act(async () => {});
    expect(importPasteHistory).toHaveBeenCalledOnce();
  });

  it("除外できなければ、記録を再開しない", async () => {
    vi.mocked(pasteRecording).mockResolvedValue(false);
    vi.mocked(skipPasteHistory).mockRejectedValue(new Error("full"));
    await show();
    await record();
    expect(setPasteRecording).not.toHaveBeenCalled();
  });

  it("失敗しても、例外にしない", async () => {
    all.forEach((mock) => vi.mocked(mock).mockRejectedValue(new Error("no")));
    vi.mocked(loadPasteHistory).mockRejectedValue(new Error("no"));
    vi.mocked(pasteRecording).mockRejectedValue(new Error("no"));
    await show();
    fireEvent.change(screen.getByLabelText("追加する文字列"), {
      target: { value: "new" },
    });
    await click("追加");
    await click("fixed");
    await record();
    vi.mocked(readClipboard).mockRejectedValue(new Error("no"));
    await record();
    await record();
    await click("閉じる");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("消すのに失敗しても、例外にしない", async () => {
    vi.mocked(removePasteHistory).mockRejectedValue(new Error("no"));
    vi.mocked(clearPasteHistory).mockRejectedValue(new Error("no"));
    await show();
    await click("old を選ぶ", "checkbox");
    await click("選択を削除");
    await click("全履歴を消去");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("OS の枠が無ければ、見出しと閉じるボタンを出す", async () => {
    vi.mocked(isDecorated).mockResolvedValue(false);
    await show();
    await click("ウィンドウを閉じる");
    expect(quitApp).toHaveBeenCalled();
  });

  it("設定を読めなければ、何も出さない", async () => {
    vi.mocked(loadConfig).mockRejectedValue(new Error("no"));
    await show();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(importPasteHistory).not.toHaveBeenCalled();
  });
});
