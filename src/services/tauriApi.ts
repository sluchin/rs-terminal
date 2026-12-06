import { commands } from "@/bindings";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

/** 疑似端末の出力を知らせるイベントの名前 (バックエンドの `EVENT_OUTPUT`). */
const EVENT_OUTPUT = "pty-output";
/** 疑似端末の中のプロセスの終了を知らせるイベントの名前 (バックエンドの `EVENT_EXIT`). */
const EVENT_EXIT = "pty-exit";

/**
 * シェルを疑似端末の中で起動する. 同じ ID の疑似端末があれば, 置き換える.
 *
 * @param id - 疑似端末の ID.
 * @param rows - 行数.
 * @param cols - 桁数.
 */
export async function startPty(
  id: number,
  rows: number,
  cols: number,
): Promise<void> {
  await commands.startPty(id, rows, cols);
}

/**
 * 疑似端末に文字列を書き込む (キー入力の送信).
 *
 * @param id - 疑似端末の ID.
 * @param data - 書き込む文字列.
 */
export async function writePty(id: number, data: string): Promise<void> {
  await commands.writePty(id, data);
}

/**
 * 疑似端末の大きさを変える.
 *
 * @param id - 疑似端末の ID.
 * @param rows - 行数.
 * @param cols - 桁数.
 */
export async function resizePty(
  id: number,
  rows: number,
  cols: number,
): Promise<void> {
  await commands.resizePty(id, rows, cols);
}

/**
 * 疑似端末を終了する.
 *
 * @param id - 疑似端末の ID.
 */
export async function stopPty(id: number): Promise<void> {
  await commands.stopPty(id);
}

/** `pty-output` のペイロード (バックエンドの `PtyOutput`). */
interface OutputPayload {
  id: number;
  data: string;
}

/** `pty-exit` のペイロード (バックエンドの `PtyExit`). */
interface ExitPayload {
  id: number;
}

/**
 * 指定した疑似端末の出力を受け取る.
 *
 * @param id - 疑似端末の ID.
 * @param handler - 出力の文字列を受け取る関数.
 * @returns 受け取りをやめる関数.
 */
export function onPtyOutput(
  id: number,
  handler: (text: string) => void,
): Promise<UnlistenFn> {
  return listen<OutputPayload>(EVENT_OUTPUT, (event) => {
    if (event.payload.id === id) handler(event.payload.data);
  });
}

/**
 * 指定した疑似端末の中のプロセスの終了を受け取る.
 *
 * @param id - 疑似端末の ID.
 * @param handler - 終了を受け取る関数.
 * @returns 受け取りをやめる関数.
 */
export function onPtyExit(
  id: number,
  handler: () => void,
): Promise<UnlistenFn> {
  return listen<ExitPayload>(EVENT_EXIT, (event) => {
    if (event.payload.id === id) handler();
  });
}
