import log from "loglevel";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  findAnomaly,
  HISTORY_SIZE,
  installImeMonitor,
  SETTLE_MS,
  type ImeMonitor,
} from "@/imeMonitor";

describe("findAnomaly", () => {
  it.each([
    ["画面", "画面", "", null],
    ["画面", "画面\r", "前", null],
    ["画面", "", "", "lost"],
    ["画面", "画面画面", "", "duplicated"],
    ["です", "画面です", "画面", "resent"],
  ])("確定 %s, 送信 %s", (committed, sent, previous, expected) => {
    expect(findAnomaly(committed, sent, previous)).toBe(expected);
  });
});

describe("installImeMonitor", () => {
  let container: HTMLElement;
  let monitor: ImeMonitor;
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.useFakeTimers();
    container = document.createElement("div");
    warn = vi.spyOn(log.getLogger("ime"), "warn").mockImplementation(() => {});
    monitor = installImeMonitor(container);
  });
  afterEach(() => {
    monitor.dispose();
    warn.mockRestore();
    vi.useRealTimers();
  });

  const fire = (event: Event): void => {
    container.dispatchEvent(event);
  };
  const key = (keyCode: number): void =>
    fire(new KeyboardEvent("keydown", { keyCode }));
  const commit = (data: string): void =>
    fire(new CompositionEvent("compositionend", { data }));

  it("確定した文字を 1 回だけ送れば, 何も書かない", () => {
    key(229);
    fire(new CompositionEvent("compositionstart"));
    commit("画面");
    monitor.sent("画面");
    vi.advanceTimersByTime(SETTLE_MS);
    expect(warn).not.toHaveBeenCalled();
  });

  it("2 回送ったら, 確定した文字と, 送った文字を書く", () => {
    key(229);
    fire(new InputEvent("input", { data: "画面", inputType: "insertText" }));
    commit("画面");
    monitor.sent("画面");
    monitor.sent("画面");
    vi.advanceTimersByTime(SETTLE_MS);
    expect(warn).toHaveBeenCalledTimes(1);
    const message = warn.mock.calls[0][0] as string;
    expect(message).toContain('(duplicated): committed="画面"');
    expect(message).toContain('sent=["画面","画面"]');
    expect(message).toContain("keydown(229)");
    expect(message).toContain('input(insertText,"画面",false)');
  });

  it("待つあいだに次の操作があれば, その前に比べる", () => {
    commit("画面");
    key(13);
    commit("です");
    fire(new CompositionEvent("compositionstart"));
    commit("。");
    commit("あ");
    expect(warn).toHaveBeenCalledTimes(3);
  });

  it("取り消した変換と, 変換中でないキーの文字は, 扱わない", () => {
    commit("");
    fire(new Event("input"));
    for (let i = 0; i <= HISTORY_SIZE; i++) monitor.sent("a");
    key(65);
    vi.advanceTimersByTime(SETTLE_MS);
    expect(warn).not.toHaveBeenCalled();
  });

  it("添えるイベントは, 直前の分だけ", () => {
    key(229);
    for (let i = 0; i < HISTORY_SIZE; i++) key(65);
    commit("画面");
    vi.advanceTimersByTime(SETTLE_MS);
    expect(warn.mock.calls[0][0]).not.toContain("keydown(229)");
  });

  it("やめたあとは, 何も書かない", () => {
    commit("画面");
    monitor.dispose();
    commit("画面");
    vi.advanceTimersByTime(SETTLE_MS);
    expect(warn).not.toHaveBeenCalled();
  });
});
