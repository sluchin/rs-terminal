import type { LayoutAction } from "@/layout";
import type { Keybindings } from "@/services/tauriApi";
import { t } from "@/i18n";

/** 選んでいる画面 (端末) に届ける操作. レイアウトの状態は変えない. */
export type PaneCommand = { type: "find" | "copy" | "paste" | "selectAll" };

/** クリップボードの履歴を開く操作. */
export type HistoryCommand = { type: "pasteHistory" };

/** キーで呼べる操作. レイアウトを変える操作, 画面に届ける操作, 履歴を開く操作. */
export type AppAction = LayoutAction | PaneCommand | HistoryCommand;

/**
 * 操作が, 画面に届けるものかを調べる.
 *
 * @param action - 操作.
 * @returns 画面に届ける操作なら `true`.
 */
export function isPaneCommand(action: AppAction): action is PaneCommand {
  return ["find", "copy", "paste", "selectAll"].includes(action.type);
}

/** キーを割り当てられる操作の名前. 設定ファイルの `keybindings` のキーと同じ. */
export type KeyAction = keyof Keybindings;

/** 操作の名前と, 実際の操作の対応. 並べた順に, 同じキーの割り当てを調べる (先のものが優先). */
const ACTIONS: Array<[KeyAction, AppAction]> = [
  ["newTab", { type: "newTab" }],
  ["closePane", { type: "closeActivePane" }],
  ["splitRow", { type: "split", direction: "row" }],
  ["splitColumn", { type: "split", direction: "column" }],
  ["nextTab", { type: "cycleTab", delta: 1 }],
  ["prevTab", { type: "cycleTab", delta: -1 }],
  ["moveTabNext", { type: "moveActiveTab", delta: 1 }],
  ["moveTabPrev", { type: "moveActiveTab", delta: -1 }],
  ["find", { type: "find" }],
  ["copy", { type: "copy" }],
  ["paste", { type: "paste" }],
  ["pasteHistory", { type: "pasteHistory" }],
  ["selectAll", { type: "selectAll" }],
];

/** キー名の別名と, `KeyboardEvent.code` の対応. 英字, 数字, F1 から F12 は, 別に扱う. */
const NAMED_KEYS: Record<string, string> = {
  pageup: "PageUp",
  pagedown: "PageDown",
  home: "Home",
  end: "End",
  tab: "Tab",
  enter: "Enter",
  space: "Space",
  backspace: "Backspace",
  delete: "Delete",
  insert: "Insert",
  up: "ArrowUp",
  down: "ArrowDown",
  left: "ArrowLeft",
  right: "ArrowRight",
  arrowup: "ArrowUp",
  arrowdown: "ArrowDown",
  arrowleft: "ArrowLeft",
  arrowright: "ArrowRight",
};

/** 割り当てた 1 つのキー. */
export interface Chord {
  /** `KeyboardEvent.code` (`KeyT`, `PageDown` など). */
  code: string;
  /** Ctrl か Cmd のどちらか (設定の `Mod`). */
  mod: boolean;
  ctrl: boolean;
  meta: boolean;
  alt: boolean;
  shift: boolean;
}

/** キーの割り当て 1 件. */
export interface KeymapEntry {
  action: AppAction;
  chord: Chord;
}

/** キーの割り当て全体と, 解釈できなかった割り当ての理由. */
export interface Keymap {
  entries: KeymapEntry[];
  errors: string[];
}

/**
 * キーの名前を, `KeyboardEvent.code` にする.
 *
 * @param name - キーの名前 (`T`, `5`, `F3`, `PageUp` など. 大文字と小文字を区別しない).
 * @returns `code`. 知らない名前なら `null`.
 */
function codeOf(name: string): string | null {
  if (/^[a-z]$/i.test(name)) return `Key${name.toUpperCase()}`;
  if (/^[0-9]$/.test(name)) return `Digit${name}`;
  if (/^f([1-9]|1[0-2])$/i.test(name)) return name.toUpperCase();
  return NAMED_KEYS[name.toLowerCase()] ?? null;
}

/**
 * `Mod+Shift+T` の形の文字列を解釈する.
 *
 * 修飾キーは `Mod` (Ctrl か Cmd), `Ctrl`, `Cmd` (`Meta`, `Super` も可), `Alt` (`Option` も可), `Shift`.
 * 最後がキーの名前. 文字を打つだけのキーを奪わないよう, `Shift` 以外の修飾キーが 1 つは要る.
 *
 * @param text - 割り当ての文字列.
 * @returns 解釈した割り当て. 解釈できないときは, 理由の文字列.
 */
export function parseChord(text: string): Chord | string {
  const parts = text.split("+").map((part) => part.trim());
  const key = parts[parts.length - 1];
  const code = codeOf(key);
  if (code === null) return t("Unknown key name: {key}", { key });
  const chord: Chord = {
    code,
    mod: false,
    ctrl: false,
    meta: false,
    alt: false,
    shift: false,
  };
  for (const name of parts.slice(0, -1)) {
    switch (name.toLowerCase()) {
      case "mod":
        chord.mod = true;
        break;
      case "ctrl":
      case "control":
        chord.ctrl = true;
        break;
      case "cmd":
      case "meta":
      case "super":
        chord.meta = true;
        break;
      case "alt":
      case "option":
        chord.alt = true;
        break;
      case "shift":
        chord.shift = true;
        break;
      default:
        return t("Unknown modifier key name: {name}", { name });
    }
  }
  if (!chord.mod && !chord.ctrl && !chord.meta && !chord.alt) {
    return t("One of Mod, Ctrl, Cmd and Alt is required");
  }
  return chord;
}

/**
 * 割り当てを, 照合に使える形にする.
 *
 * 空の文字列の割り当ては, 外す. 解釈できない割り当てと, すでに別の操作に割り当てた
 * キーは, 外して, 理由を `errors` に入れる.
 *
 * @param bindings - 設定の `keybindings`.
 * @returns 割り当てと, 外した理由.
 */
export function buildKeymap(bindings: Keybindings): Keymap {
  const entries: KeymapEntry[] = [];
  const errors: string[] = [];
  const used = new Map<string, KeyAction>();
  for (const [name, action] of ACTIONS) {
    const text = bindings[name];
    if (text === "") continue;
    const chord = parseChord(text);
    if (typeof chord === "string") {
      errors.push(
        t("Key binding {name} ({text}): {reason}", {
          name,
          text,
          reason: chord,
        }),
      );
      continue;
    }
    const signature = JSON.stringify(chord);
    const other = used.get(signature);
    if (other !== undefined) {
      errors.push(
        t("Key binding {name} ({text}): {reason}", {
          name,
          text,
          reason: t("the same key as {other}", { other }),
        }),
      );
      continue;
    }
    used.set(signature, name);
    entries.push({ action, chord });
  }
  return { entries, errors };
}

/**
 * キー入力が, 割り当てに合うかを調べる.
 *
 * `Mod` は Ctrl か Cmd. それ以外は, 押した修飾キーが割り当てと同じ (多くも少なくもない) ときだけ合う.
 *
 * @param event - キー入力 (必要な項目だけ).
 * @param chord - 割り当て.
 * @returns 合えば `true`.
 */
function matches(
  event: Pick<
    KeyboardEvent,
    "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey"
  >,
  chord: Chord,
): boolean {
  const modifiers = chord.mod
    ? event.ctrlKey || event.metaKey
    : event.ctrlKey === chord.ctrl && event.metaKey === chord.meta;
  return (
    event.code === chord.code &&
    modifiers &&
    event.altKey === chord.alt &&
    event.shiftKey === chord.shift
  );
}

/**
 * キー入力を, 操作に直す.
 *
 * @param event - キー入力 (必要な項目だけ).
 * @param keymap - キーの割り当て.
 * @returns 操作. 対応するキーでなければ `null`.
 */
export function shortcutAction(
  event: Pick<
    KeyboardEvent,
    "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey"
  >,
  keymap: Keymap,
): AppAction | null {
  return (
    keymap.entries.find((entry) => matches(event, entry.chord))?.action ?? null
  );
}

/**
 * メニューに出すキーの表記. 設定の書き方の `Mod` は, OS の修飾キーの名前にする.
 *
 * @param text - 設定の `keybindings` の文字列. 空なら, 割り当てなし.
 * @returns 表示する文字列.
 */
export function shortcutLabel(text: string): string {
  const mac = navigator.userAgent.includes("Mac");
  return text.replace("Mod", mac ? "Cmd" : "Ctrl");
}
