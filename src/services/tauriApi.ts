import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

/** 疑似端末の出力を知らせるイベントの名前 (バックエンドの `EVENT_OUTPUT`). */
const EVENT_OUTPUT = "pty-output";
/** 疑似端末の中のプロセスの終了を知らせるイベントの名前 (バックエンドの `EVENT_EXIT`). */
const EVENT_EXIT = "pty-exit";

/**
 * シェルを疑似端末の中で起動する.
 *
 * @param rows - 行数.
 * @param cols - 桁数.
 */
export function startPty(rows: number, cols: number): Promise<void> {
  return invoke("start_pty", { rows, cols });
}

/**
 * 疑似端末に文字列を書き込む (キー入力の送信).
 *
 * @param data - 書き込む文字列.
 */
export function writePty(data: string): Promise<void> {
  return invoke("write_pty", { data });
}

/**
 * 疑似端末の大きさを変える.
 *
 * @param rows - 行数.
 * @param cols - 桁数.
 */
export function resizePty(rows: number, cols: number): Promise<void> {
  return invoke("resize_pty", { rows, cols });
}

/** 疑似端末を終了する. */
export function stopPty(): Promise<void> {
  return invoke("stop_pty");
}

/**
 * 疑似端末の出力を受け取る.
 *
 * @param handler - 出力の文字列を受け取る関数.
 * @returns 受け取りをやめる関数.
 */
export function onPtyOutput(
  handler: (text: string) => void,
): Promise<UnlistenFn> {
  return listen<string>(EVENT_OUTPUT, (event) => handler(event.payload));
}

/**
 * 疑似端末の中のプロセスの終了を受け取る.
 *
 * @param handler - 終了を受け取る関数.
 * @returns 受け取りをやめる関数.
 */
export function onPtyExit(handler: () => void): Promise<UnlistenFn> {
  return listen(EVENT_EXIT, () => handler());
}
