/**
 * 画面の文字列の多言語化. 元の文字列は英語で, キーも英語の文字列にする.
 * 言語は, バックエンドが環境変数 (`LC_ALL`, `LC_MESSAGES`, `LANG`), 無ければ OS の表示言語から決める. 取れなければ, `navigator.language` を使う.
 * 翻訳が無い言語と, 翻訳が無い文字列は, 英語のまま出す.
 */

/** 翻訳の表 (英語の文字列から, その言語の文字列へ). */
type Catalog = Record<string, string>;

/** 日本語. */
const JA: Catalog = {
  "No such file or directory": "ファイルかディレクトリがありません",
  "Permission denied": "権限がありません",
  "File exists": "すでにあります",
  "Is a directory": "ディレクトリです",
  "Not a directory": "ディレクトリではありません",
  "Directory not empty": "ディレクトリが空ではありません",
  "Read-only file system": "読み取り専用のファイルシステムです",
  "No space left on device": "空き容量がありません",
  "Invalid argument": "引数が正しくありません",
  "File name too long": "ファイルの名前が長すぎます",
  Menu: "メニュー",
  "New tab": "新しいタブ",
  "New window": "新しいウィンドウ",
  "Clipboard history": "クリップボードの履歴",
  "Record the clipboard": "クリップボードを記録する",
  "Select all": "すべて選択",
  "Pin tab": "タブをピン留め",
  Minimize: "最小化",
  Maximize: "最大化",
  "Close window": "ウィンドウを閉じる",
  "Unpin tab": "ピン留めを外す",
  Pinned: "ピン留め",
  "Clear selection": "選択解除",
  Reset: "リセット",
  "Reset and clear": "リセットしてクリア",
  Paste: "貼り付け",
  Copy: "コピー",
  "Clear all history": "全履歴を消去",
  "Delete selected": "選択を削除",
  "Select {text}": "{text} を選ぶ",
  "No history": "履歴はありません",
  "Fixed phrases": "定型文",
  "Text to add": "追加する文字列",
  Add: "追加",
  "Stop logging": "ログを停止",
  "Start logging": "ログを開始",
  "About {name}": "{name} について",
  Close: "閉じる",
  Version: "バージョン",
  License: "ライセンス",
  Repository: "リポジトリ",
  Search: "検索",
  "Match case": "大文字と小文字を区別する",
  "Regular expression": "正規表現",
  "Find previous": "前を検索",
  "Find next": "次を検索",
  "Close search": "検索を閉じる",
  "Set title": "タイトルを設定",
  "Close tab": "タブを閉じる",
  "Close other tabs": "他のタブを閉じる",
  Title: "タイトル",
  Terminal: "ターミナル",
  "Close {name}": "{name} を閉じる",
  "New tab with {shell}": "{shell} で新しいタブ",
  "Open {shell} as administrator": "管理者として {shell} を開く",
  "Could not open as administrator: {error}": "管理者として開けません: {error}",
  Log: "ログ",
  "Could not start: {error}": "起動に失敗しました: {error}",
  "Could not open a pseudo terminal: {error}": "疑似端末を作れない: {error}",
  "Could not start the program ({program}): {error}":
    "プログラムを起動できない ({program}): {error}",
  "Could not read the output: {error}": "出力を読めない: {error}",
  "Could not write the input: {error}": "入力を書けない: {error}",
  "Could not resize the terminal: {error}": "大きさを変えられない: {error}",
  "The pseudo terminal is not running: {id}": "疑似端末が起動していない: {id}",
  "The shell {name} was not found": "シェル {name} が見つからない",
  "The shell {name} was not found (found: {found})":
    "シェル {name} が見つからない (見つかったもの: {found})",
  "Could not load the config: {error}": "設定を読み込めない: {error}",
  "Could not record the log: {error}": "ログを記録できない: {error}",
  "{text}... ({count} characters omitted)": "{text}... ({count} 文字を省略)",
  "Could not read the config file ({path}): {error}":
    "設定ファイルを読めない ({path}): {error}",
  "The config file is malformed ({path}): {error}":
    "設定ファイルの書式が正しくない ({path}): {error}",
  "Could not open the log file ({path}): {error}":
    "ログのファイルを開けない ({path}): {error}",
  "Unknown key name: {key}": "キーの名前が分からない: {key}",
  "Unknown modifier key name: {name}": "修飾キーの名前が分からない: {name}",
  "One of Mod, Ctrl, Cmd and Alt is required":
    "Mod、Ctrl、Cmd、Alt のどれかが要る",
  "Key binding {name} ({text}): {reason}":
    "キーの割り当て {name} ({text}): {reason}",
  "the same key as {other}": "{other} と同じキー",
  "Version {version} is available": "新しい版 {version} があります",
  "Version {version} will be installed when you quit":
    "新しい版 {version} は、終了するときに入れ替えます",
  "Could not download version {version}":
    "新しい版 {version} をダウンロードできませんでした",
  Update: "更新する",
  "Downloading...": "ダウンロード中...",
  "Open the release page": "リリースページを開く",
  "Check for updates": "更新を確認",
  "No updates found": "新しい版はありません",
};

/** 言語ごとの翻訳の表. */
const CATALOGS: Record<string, Catalog> = { ja: JA };

/**
 * ロケール (`ja-JP` など) から, 言語 (`ja`) を取り出す.
 *
 * @param locale - ロケール. 無ければ英語.
 * @returns 言語の符号 (小文字).
 */
export function languageOf(locale: string | undefined): string {
  return (locale ?? "en").split(/[-_]/)[0].toLowerCase();
}

let current = languageOf(navigator.language);

/**
 * 使う言語を決める.
 *
 * @param language - 言語の符号 (`ja`, `en` など).
 */
export function setLanguage(language: string): void {
  current = language;
}

/**
 * 使っている言語を返す.
 *
 * @returns 言語の符号.
 */
export function getLanguage(): string {
  return current;
}

/**
 * 文字列を, 使っている言語にする. 翻訳が無ければ, 元の (英語の) 文字列.
 * 文字列の中の `{名前}` は, `values` の値に替える.
 *
 * @param text - 英語の文字列.
 * @param values - `{名前}` に入れる値.
 * @returns 翻訳した文字列.
 */
export function t(text: string, values: Record<string, string> = {}): string {
  const translated = CATALOGS[current]?.[text] ?? text;
  return translated.replace(
    /\{(\w+)\}/g,
    (match, name: string) => values[name] ?? match,
  );
}

/**
 * ファイル操作の失敗の文 (`パス: 理由 (os error 番号)`) の, 理由を訳す.
 * 理由は OS が返す英語の文で, 翻訳の表に無い理由は, そのまま返す. `: ` の無い文は, 全体を理由として扱う.
 *
 * @param message - 失敗の文.
 * @returns 訳した文.
 */
export function translateError(message: string): string {
  const at = message.lastIndexOf(": ");
  const head = at < 0 ? "" : message.slice(0, at + 2);
  const tail = message.slice(head.length);
  const suffix = / \(os error \d+\)$/.exec(tail)?.[0] ?? "";
  const reason = tail.slice(0, tail.length - suffix.length);
  return `${head}${t(reason)}${suffix}`;
}

/**
 * 値を含む英語の文 (バックエンドの失敗の文) を, 使っている言語にする.
 * 翻訳の表の `{名前}` を含む文字列を, 型として照合して, 値を入れ替える. 合う型が無ければ, そのまま返す.
 *
 * @param message - バックエンドの失敗の文 (英語).
 * @returns 翻訳した文字列.
 */
export function translateMessage(message: string): string {
  const catalog = CATALOGS[current];
  if (catalog === undefined) return message;
  if (catalog[message] !== undefined) return catalog[message];
  for (const [source, translated] of Object.entries(catalog)) {
    if (!source.includes("{")) continue;
    const names: string[] = [];
    const pattern = source
      .split(/\{(\w+)\}/)
      .map((part, index) => {
        if (index % 2 === 0) return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        names.push(part);
        return "([\\s\\S]*)";
      })
      .join("");
    const found = new RegExp(`^${pattern}$`).exec(message);
    if (found === null) continue;
    const values: Record<string, string> = {};
    names.forEach((name, index) => {
      values[name] = found[index + 1];
    });
    return translated.replace(/\{(\w+)\}/g, (_match, name: string) =>
      translateError(values[name]),
    );
  }
  return translateError(message);
}

/**
 * バックエンドから, 環境変数か OS の設定で決めた言語を取って, 使う言語にする. 取れなければ, `navigator.language` のまま.
 */
export async function initLanguage(): Promise<void> {
  try {
    // 静的に取り込むと, 試験の準備 (setup.ts) が, IPC を差し替える前に, 取り込んでしまう
    const { commands } = await import("@/bindings");
    setLanguage(await commands.uiLanguage());
  } catch {
    // 言語が取れなければ, ブラウザーの言語のまま使う
  }
}
