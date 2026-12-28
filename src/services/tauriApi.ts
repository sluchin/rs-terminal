import {
  commands,
  type ShellChoice,
  type FrontendLogEntry,
  type Config_Serialize,
  type ConfigResult_Serialize,
  type Keybindings_Serialize,
} from "@/bindings";
import { getBundleType, getName, getVersion } from "@tauri-apps/api/app";
import { emit, emitTo, listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { readText, writeText } from "@tauri-apps/plugin-clipboard-manager";
import { save } from "@tauri-apps/plugin-dialog";
import { t } from "@/i18n";

/** 設定 (`config.json`). */
export type Config = Config_Serialize;
export type { FrontendLogEntry, LogLevel, ShellChoice } from "@/bindings";

/** キーの割り当て (設定の `keybindings`). */
export type Keybindings = Keybindings_Serialize;
/** 設定の読み込みの結果. 読めなくても, 既定の設定を持つ. */
export type ConfigResult = ConfigResult_Serialize;

/** 疑似端末の出力を知らせるイベントの名前 (バックエンドの `EVENT_OUTPUT`). */
const EVENT_OUTPUT = "pty-output";
/** 疑似端末の中のプロセスの終了を知らせるイベントの名前 (バックエンドの `EVENT_EXIT`). */
const EVENT_EXIT = "pty-exit";
/** ログを書けずに記録が止まったことを知らせるイベントの名前 (バックエンドの `EVENT_LOG_FAILED`). */
const EVENT_LOG_FAILED = "log-failed";

/**
 * 設定ファイルを読み込む. 読めなくても, 既定の設定と理由を返す.
 *
 * @returns 使う設定と, 読めなかったときの理由.
 */
export function loadConfig(): Promise<ConfigResult> {
  return commands.loadConfig();
}

/**
 * フロントエンドのログを, バックエンドのログ (標準エラー出力とログファイル) へ記録する.
 *
 * @param entries - ログ (古い順).
 */
export async function logFrontendMessage(
  entries: FrontendLogEntry[],
): Promise<void> {
  await commands.logFrontendMessage(entries);
}

/**
 * アプリの中で更新を入れ替えられるかを返す.
 *
 * @returns インストーラーやパッケージから入れたアプリなら `true`. 実行ファイルだけなら `false`.
 */
export async function canInstallUpdate(): Promise<boolean> {
  return Boolean(await getBundleType());
}

/**
 * 新しいリリースをダウンロードする. 入れ替えは, アプリが終わるときにバックエンドが行う.
 */
export async function downloadUpdate(): Promise<void> {
  await commands.downloadUpdate();
}

/**
 * アプリのウィンドウを閉じて, 終了する (最後の画面のシェルが終わったとき).
 */
export function quitApp(): Promise<void> {
  return getCurrentWindow().close();
}

/**
 * OS がウィンドウの枠を描いているかを返す (Linux では描かないので, 画面がボタンを出す).
 *
 * @returns 枠があれば `true`.
 */
export function isDecorated(): Promise<boolean> {
  return getCurrentWindow().isDecorated();
}

/** このウィンドウを最小化する. */
export function minimizeWindow(): Promise<void> {
  return getCurrentWindow().minimize();
}

/** このウィンドウを最大化する. 最大化していれば, 元に戻す. */
export function toggleMaximizeWindow(): Promise<void> {
  return getCurrentWindow().toggleMaximize();
}

/**
 * クリップボードへ文字列を書く.
 *
 * @param text - 書く文字列.
 */
export function writeClipboard(text: string): Promise<void> {
  return writeText(text);
}

/**
 * クリップボードの文字列を読む.
 *
 * @returns クリップボードの文字列.
 */
export function readClipboard(): Promise<string> {
  return readText();
}

/**
 * シェルを疑似端末の中で起動する. 同じ ID の疑似端末があれば, 置き換える.
 *
 * @param id - 疑似端末の ID.
 * @param rows - 行数.
 * @param cols - 桁数.
 * @param shell - この画面で使うシェル (`listShells` が返した値). 省略したら, 設定のシェル.
 */
export async function startPty(
  id: number,
  rows: number,
  cols: number,
  shell: string | null = null,
): Promise<void> {
  await commands.startPty(id, rows, cols, shell);
}

/**
 * 新しいタブで選べるシェルの一覧を返す (Windows は, `cmd.exe` と, 見つかった PowerShell と MinGW 系の bash. ほかは空).
 *
 * @returns 選べるシェル.
 */
export function listShells(): Promise<ShellChoice[]> {
  return commands.listShells();
}

/**
 * 管理者として開けるシェルの一覧を返す (Windows は, `cmd.exe` と, 見つかった PowerShell. ほかは空).
 *
 * @returns 管理者として開けるシェル.
 */
export function listAdminShells(): Promise<ShellChoice[]> {
  return commands.listAdminShells();
}

/**
 * 管理者として, 選んだシェルで, アプリをもう 1 つ起動する (Windows だけ). 確認の画面 (UAC) を待つ.
 *
 * @param shell - 最初のタブで使うシェル (`listAdminShells` が返した値).
 * @returns 起動したら `true`, 確認の画面でやめたら `false`. 失敗したら, 理由の文字列で拒否する.
 */
export function openAdminWindow(shell: string): Promise<boolean> {
  return commands.openAdminWindow(shell);
}

/**
 * 新しいウィンドウを開く. 大きさなどは, 最初のウィンドウと同じ.
 *
 * @returns 開いたら解決する. 失敗したら, 理由の文字列で拒否する.
 */
export async function newWindow(): Promise<void> {
  await commands.newWindow();
}

/**
 * このウィンドウの名前を返す (最初のウィンドウは `main`, 新しいウィンドウは `w2`, `w3`, ...).
 *
 * @returns ウィンドウの名前.
 */
export function windowLabel(): string {
  return getCurrentWindow().label;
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

/**
 * ログのファイルを, 保存の画面で選ぶ.
 *
 * @param defaultName - 画面に出す, ファイルの名前の初期値.
 * @returns 選んだファイルの場所. 取りやめたら null.
 */
export function chooseLogFile(defaultName: string): Promise<string | null> {
  return save({
    defaultPath: defaultName,
    filters: [{ name: t("Log"), extensions: ["log", "txt"] }],
  });
}

/**
 * 疑似端末の出力を, ファイルへ記録し始める.
 *
 * @param id - 疑似端末の ID.
 * @param path - 記録するファイルの場所.
 */
export async function startLog(id: number, path: string): Promise<void> {
  await commands.startLog(id, path);
}

/**
 * 疑似端末の出力の記録を止める.
 *
 * @param id - 疑似端末の ID.
 */
export async function stopLog(id: number): Promise<void> {
  await commands.stopLog(id);
}

/**
 * 疑似端末の出力を, 記録中か調べる.
 *
 * @param id - 疑似端末の ID.
 * @returns 記録中なら true.
 */
export function isLogging(id: number): Promise<boolean> {
  return commands.isLogging(id);
}

/** `pty-output` のペイロード (バックエンドの `PtyOutput`). */
interface OutputPayload {
  id: number;
  data: string;
}

/** メニューの「〜について」を選んだときに, バックエンドが送るイベント (`menu::ABOUT_EVENT`). */
const EVENT_ABOUT = "menu-about";

/** アプリの名前とバージョン. */
export interface AppInfo {
  /** アプリの名前. */
  name: string;
  /** バージョン. */
  version: string;
}

/**
 * アプリの名前とバージョンを読む.
 *
 * @returns 名前とバージョン (`tauri.conf.json` の値).
 */
export async function getAppInfo(): Promise<AppInfo> {
  const [name, version] = await Promise.all([getName(), getVersion()]);
  return { name, version };
}

/**
 * メニューの「〜について」が選ばれたときの通知を受け取る.
 *
 * @param handler - 選ばれたときに呼ぶ関数.
 * @returns 受け取りをやめる関数.
 */
export function onAboutRequested(handler: () => void): Promise<UnlistenFn> {
  // このウィンドウに向けた通知だけを受け取る (ほかのウィンドウの「〜について」では, 開かない).
  return getCurrentWindow().listen(EVENT_ABOUT, () => handler());
}

/** `log-failed` のペイロード (バックエンドの `LogFailed`). */
interface LogFailedPayload {
  id: number;
  message: string;
}

/**
 * ログを書けずに記録が止まったら呼ぶ処理を登録する. 全ウィンドウに届くので, ID で自分の画面かを調べる.
 *
 * @param handler - 疑似端末の ID と, 理由を受け取る処理.
 * @returns 登録を外す関数.
 */
export function onLogFailed(
  handler: (id: number, message: string) => void,
): Promise<UnlistenFn> {
  return listen<LogFailedPayload>(EVENT_LOG_FAILED, (event) =>
    handler(event.payload.id, event.payload.message),
  );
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

/**
 * クリップボードの履歴を読む.
 *
 * @param save - ファイルに保存するか (設定の `savePasteHistory`).
 * @returns 新しい順の文字列.
 */
export function loadPasteHistory(save: boolean): Promise<string[]> {
  return commands.loadPasteHistory(save);
}

/**
 * 文字列を, クリップボードの履歴に入れる.
 *
 * @param text - 入れる文字列.
 * @param save - ファイルに保存するか (設定の `savePasteHistory`).
 */
export async function addPasteHistory(
  text: string,
  save: boolean,
): Promise<void> {
  await commands.addPasteHistory(text, save);
}

/**
 * クリップボードの履歴を消す.
 *
 * @param save - ファイルに保存するか (設定の `savePasteHistory`).
 */
export async function clearPasteHistory(save: boolean): Promise<void> {
  await commands.clearPasteHistory(save);
}

/**
 * 指定した文字列だけを, クリップボードの履歴から消す.
 *
 * @param texts - 消す文字列.
 * @param save - ファイルに保存するか (設定の `savePasteHistory`).
 */
export async function removePasteHistory(
  texts: string[],
  save: boolean,
): Promise<void> {
  await commands.removePasteHistory(texts, save);
}

/**
 * 記録する設定のときだけ, 貼り付けた文字列を, 履歴に入れる.
 *
 * @param text - 入れる文字列.
 * @param save - ファイルに保存するか (設定の `savePasteHistory`).
 */
export async function recordPasteHistory(
  text: string,
  save: boolean,
): Promise<void> {
  await commands.recordPasteHistory(text, save);
  await emit(HISTORY_CHANGED);
}

/**
 * クリップボードを記録するかを読む.
 *
 * @returns 記録するなら true.
 */
export function pasteRecording(): Promise<boolean> {
  return commands.pasteRecording();
}

/**
 * クリップボードを記録するかを変える.
 *
 * @param recording - 記録するかどうか.
 */
export async function setPasteRecording(recording: boolean): Promise<void> {
  await commands.setPasteRecording(recording);
}

/** 履歴が変わったことを知らせるイベント. */
const HISTORY_CHANGED = "paste-history-changed";
/** 履歴のウィンドウで選んだ文字列を, 貼り付ける先へ送るイベント. */
const HISTORY_PASTE = "history-paste";

/**
 * クリップボードの履歴のウィンドウを開く. 開いていれば, 前に出す.
 *
 * @param title - ウィンドウのタイトル.
 */
export async function openHistoryWindow(title: string): Promise<void> {
  await commands.openHistory(title);
}

/**
 * ほかのアプリがクリップボードに入れた文字列を, 履歴に入れる.
 * 記録を止めているときと, 消した文字列は, 入らない.
 *
 * @param text - 文字列.
 * @param save - ファイルに保存するか (設定の `savePasteHistory`).
 */
export async function importPasteHistory(
  text: string,
  save: boolean,
): Promise<void> {
  await commands.importPasteHistory(text, save);
  await emit(HISTORY_CHANGED);
}

/**
 * 文字列を, 自動では履歴に入れないようにする.
 *
 * @param text - 文字列.
 * @param save - ファイルに保存するか (設定の `savePasteHistory`).
 */
export async function skipPasteHistory(
  text: string,
  save: boolean,
): Promise<void> {
  await commands.skipPasteHistory(text, save);
}

/**
 * 履歴が変わったら呼ぶ処理を登録する.
 *
 * @param handler - 処理.
 * @returns 登録を外す関数.
 */
export function onHistoryChanged(handler: () => void): Promise<UnlistenFn> {
  return listen(HISTORY_CHANGED, () => handler());
}

/**
 * 文字列を, 指定したウィンドウの端末に貼り付けるよう頼む.
 *
 * @param owner - ウィンドウの名前.
 * @param text - 文字列.
 */
export async function pasteToWindow(
  owner: string,
  text: string,
): Promise<void> {
  await emitTo(owner, HISTORY_PASTE, text);
}

/**
 * このウィンドウへの貼り付けを頼まれたら呼ぶ処理を登録する.
 *
 * @param handler - 貼り付ける文字列を受け取る処理.
 * @returns 登録を外す関数.
 */
export function onHistoryPaste(
  handler: (text: string) => void,
): Promise<UnlistenFn> {
  return getCurrentWindow().listen<string>(HISTORY_PASTE, (event) =>
    handler(event.payload),
  );
}
