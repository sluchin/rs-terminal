import { beforeEach, describe, expect, it, vi } from "vitest";

const { invoke, listen } = vi.hoisted(() => ({
  invoke: vi.fn(),
  listen: vi.fn(),
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("@tauri-apps/api/event", () => ({ listen }));

import {
  onPtyExit,
  onPtyOutput,
  resizePty,
  startPty,
  stopPty,
  writePty,
} from "@/services/tauriApi";

describe("tauriApi", () => {
  beforeEach(() => {
    invoke.mockReset().mockResolvedValue(undefined);
    listen.mockReset();
  });

  it("startPty は start_pty を行数と桁数つきで呼ぶ", async () => {
    await startPty(24, 80);
    expect(invoke).toHaveBeenCalledWith("start_pty", { rows: 24, cols: 80 });
  });

  it("writePty は write_pty を呼ぶ", async () => {
    await writePty("ls\r");
    expect(invoke).toHaveBeenCalledWith("write_pty", { data: "ls\r" });
  });

  it("resizePty は resize_pty を呼ぶ", async () => {
    await resizePty(30, 100);
    expect(invoke).toHaveBeenCalledWith("resize_pty", { rows: 30, cols: 100 });
  });

  it("stopPty は stop_pty を呼ぶ", async () => {
    await stopPty();
    expect(invoke).toHaveBeenCalledWith("stop_pty");
  });

  it("onPtyOutput は出力のイベントのペイロードを渡す", async () => {
    const unlisten = vi.fn();
    listen.mockResolvedValue(unlisten);
    const handler = vi.fn();
    expect(await onPtyOutput(handler)).toBe(unlisten);
    expect(listen.mock.calls[0][0]).toBe("pty-output");
    listen.mock.calls[0][1]({ payload: "hello" });
    expect(handler).toHaveBeenCalledWith("hello");
  });

  it("onPtyExit は終了のイベントで呼ぶ", async () => {
    listen.mockResolvedValue(vi.fn());
    const handler = vi.fn();
    await onPtyExit(handler);
    expect(listen.mock.calls[0][0]).toBe("pty-exit");
    listen.mock.calls[0][1]({ payload: null });
    expect(handler).toHaveBeenCalledOnce();
  });
});
