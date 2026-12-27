import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
} from "react";
import log from "loglevel";
import { t } from "@/i18n";

/** {@link PasteHistoryDialog} の引数. */
export interface PasteHistoryDialogProps {
  /** 新しい順の文字列. */
  entries: readonly string[];
  /** いつも出す定型の文字列 (設定の `pasteHistoryDefaults`). */
  defaults: readonly string[];
  /** クリップボードを記録するかどうか. */
  recording: boolean;
  /** 記録するかどうかを変えるときに呼ぶ. */
  onRecord: (recording: boolean) => void;
  /** 入力欄の文字列を, 履歴に足すときに呼ぶ. */
  onAdd: (text: string) => void;
  /** 入力欄へ貼る文字列を読む. */
  readClipboard: () => Promise<string>;
  /** キー入力が, 貼り付けに割り当てたキーかを返す (設定の `keybindings.paste`). */
  isPasteKey: (event: ReactKeyboardEvent) => boolean;
  /** 文字列を選んだときに呼ぶ. */
  onSelect: (text: string) => void;
  /** 選んだ文字列だけを消すときに呼ぶ. */
  onRemove: (texts: string[]) => void;
  /** 「全履歴を消去」を押したときに呼ぶ. */
  onClear: () => void;
  /** ダイアログを閉じるときに呼ぶ. */
  onClose: () => void;
}

/**
 * クリップボードの履歴から, 貼り付ける文字列を選ぶダイアログ.
 *
 * ほかのアプリでコピーした文字列は, 入力欄に貼って「追加」で足せる (`Ctrl+Enter` でも足せる).
 * 入力欄へは, 右クリックか, 貼り付けに割り当てたキーで貼れる.
 * チェックを付けた項目は, 「選択を削除」か `Delete` で消せる (チェックが無ければ, `Delete` はいまの項目を消す).
 * クリックか Enter で選ぶ. 上下の矢印か `Ctrl+P`, `Ctrl+N` で移る.
 * Esc, 「閉じる」, ダイアログの外を押すと, 閉じる.
 *
 * @param props - {@link PasteHistoryDialogProps}.
 * @returns ダイアログを表す要素.
 */
export default function PasteHistoryDialog({
  entries,
  defaults,
  recording,
  onRecord,
  onAdd,
  readClipboard,
  isPasteKey,
  onSelect,
  onRemove,
  onClear,
  onClose,
}: PasteHistoryDialogProps): ReactElement {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState("");
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  // 消したあとなどに, 履歴に無い文字列のチェックは数えない.
  const selected = entries.filter((entry) => checked.has(entry));

  // 最後にフォーカスした項目. 項目のほかにフォーカスしたら, undefined.
  const focused = useRef<{ text: string; checkbox: boolean }>(undefined);

  // 開いたら, いちばん新しい項目 (無ければ, ダイアログ) にフォーカスする.
  // 履歴が変わっても, フォーカスは動かさない (Enter で, 別の項目を貼ったり消したりしないように).
  useEffect(() => {
    const dialog = dialogRef.current as HTMLDivElement;
    const active = document.activeElement;
    if (active !== dialog && dialog.contains(active)) return;
    // 要素が作り直されたり動いたりして外れたら, 同じ項目の同じ部品に戻す
    const rows = Array.from(dialog.querySelectorAll("li"));
    const last = focused.current;
    const same =
      last &&
      rows
        .find(
          (row) =>
            (row.querySelector("button") as HTMLButtonElement).title ===
            last.text,
        )
        ?.querySelector<HTMLElement>(last.checkbox ? "input" : "button");
    (same ?? rows[0]?.querySelector("button") ?? dialog).focus();
  }, [entries]);

  const toggle = (entry: string): void => {
    setChecked((current) => {
      const next = new Set(current);
      if (!next.delete(entry)) next.add(entry);
      return next;
    });
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        onClose();
        return;
      }
      // 入力欄の中の矢印と Ctrl+P, Ctrl+N, Delete は, 文字の編集に使う.
      if (event.target instanceof HTMLTextAreaElement) return;
      const dialog = dialogRef.current as HTMLDivElement;
      // フォーカスがある行 (項目のボタンか, チェックボックス).
      const row = document.activeElement?.closest("li");
      if (event.key === "Delete") {
        const index = row?.dataset.index;
        const focused = index === undefined ? [] : [entries[Number(index)]];
        const targets = selected.length > 0 ? selected : focused;
        if (targets.length > 0) onRemove(targets);
        return;
      }
      const down =
        event.key === "ArrowDown" || (event.ctrlKey && event.key === "n");
      const up =
        event.key === "ArrowUp" || (event.ctrlKey && event.key === "p");
      if (!down && !up) return;
      event.preventDefault();
      const items = Array.from(
        dialog.querySelectorAll<HTMLButtonElement>("li button"),
      );
      const current = items.findIndex((item) => item.closest("li") === row);
      items[current + (down ? 1 : -1)]?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, onRemove, entries, selected]);

  const add = (): void => {
    if (draft.trim() === "") return;
    onAdd(draft);
    setDraft("");
  };

  const pasteIntoDraft = (): void => {
    readClipboard()
      .then((text) => setDraft((current) => current + text))
      .catch((e) => log.debug("read clipboard failed", e));
  };

  // 定型文は設定で決めるので, 消せない (チェックボックスを付けない).
  const list = (items: readonly string[], removable: boolean): ReactElement => (
    <ul>
      {items.map((item, index) => (
        <li
          // 履歴は同じ文字列が無いので, 順番が変わっても, 同じ要素を使う (押している間に変わっても, クリックを失わない).
          key={removable ? item : `${index}:${item}`}
          data-index={removable ? index : undefined}
        >
          {removable && (
            <input
              type="checkbox"
              aria-label={t("Select {text}", { text: item })}
              checked={checked.has(item)}
              onChange={() => toggle(item)}
            />
          )}
          <button title={item} onClick={() => onSelect(item)}>
            {item.replace(/\r?\n/g, "↵")}
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="about-backdrop" onMouseDown={onClose}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t("Clipboard history")}
        tabIndex={-1}
        className="about paste-history"
        onMouseDown={(event) => event.stopPropagation()}
        onFocus={(event) => {
          const button = event.target.closest("li")?.querySelector("button");
          focused.current = button
            ? {
                text: button.title,
                checkbox: event.target instanceof HTMLInputElement,
              }
            : undefined;
        }}
      >
        <h2>{t("Clipboard history")}</h2>
        <label className="paste-history-record">
          <input
            type="checkbox"
            checked={recording}
            onChange={(event) => onRecord(event.target.checked)}
          />
          {t("Record the clipboard")}
        </label>
        <div className="paste-history-list">
          {entries.length === 0 ? (
            <p>{t("No history")}</p>
          ) : (
            list(entries, true)
          )}
          {defaults.length > 0 && (
            <>
              <h3>{t("Fixed phrases")}</h3>
              {list(defaults, false)}
            </>
          )}
        </div>
        <div className="paste-history-add">
          <textarea
            aria-label={t("Text to add")}
            placeholder={t("Text to add")}
            rows={2}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && event.ctrlKey) {
                event.preventDefault();
                add();
              } else if (isPasteKey(event)) {
                event.preventDefault();
                pasteIntoDraft();
              }
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              pasteIntoDraft();
            }}
          />
          <button disabled={draft.trim() === ""} onClick={add}>
            {t("Add")}
          </button>
        </div>
        <div className="paste-history-actions">
          <button
            disabled={selected.length === 0}
            onClick={() => onRemove(selected)}
          >
            {t("Delete selected")}
          </button>
          <button disabled={entries.length === 0} onClick={onClear}>
            {t("Clear all history")}
          </button>
          <button onClick={onClose}>{t("Close")}</button>
        </div>
      </div>
    </div>
  );
}
