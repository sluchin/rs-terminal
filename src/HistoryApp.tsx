import { useCallback, useEffect, useState, type ReactElement } from "react";
import log from "loglevel";
import PasteHistoryDialog from "@/components/PasteHistoryDialog";
import { t } from "@/i18n";
import { useFrameless } from "@/useFrameless";
import { buildKeymap, shortcutAction } from "@/keymap";
import {
  addPasteHistory,
  clearPasteHistory,
  importPasteHistory,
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

/** {@link HistoryApp} の引数. */
export interface HistoryAppProps {
  /** 貼り付ける先のウィンドウの名前. */
  owner: string;
}

/**
 * クリップボードの履歴のウィンドウ. 閉じるまで出しておき, 選んだ文字列を, 開いた元のウィンドウへ貼る.
 *
 * @param props - {@link HistoryAppProps}.
 * @returns 画面全体.
 */
export default function HistoryApp({
  owner,
}: HistoryAppProps): ReactElement | null {
  const [loaded, setLoaded] = useState<ConfigResult | null>(null);
  const [entries, setEntries] = useState<readonly string[]>([]);
  const [recording, setRecording] = useState(true);
  const frameless = useFrameless();
  const save = loaded?.config.savePasteHistory;

  useEffect(() => {
    loadConfig()
      .then(setLoaded)
      .catch((e) => log.error("load_config failed", e));
    pasteRecording()
      .then(setRecording)
      .catch((e) => log.error("paste_recording failed", e));
  }, []);

  // 変わっていなければ, 置き換えない (置き換えると, 入力欄からフォーカスが移る).
  const reload = useCallback(async (): Promise<void> => {
    // 呼ぶのは, 設定を読んだあとだけ
    await loadPasteHistory(save as boolean)
      .then((next) =>
        setEntries((current) =>
          JSON.stringify(current) === JSON.stringify(next) ? current : next,
        ),
      )
      .catch((e) => log.error("load_paste_history failed", e));
  }, [save]);

  // ほかのアプリでコピーした文字列を, 履歴に入れてから読む.
  useEffect(() => {
    if (save === undefined) return;
    const onFocus = (): void => {
      // 設定を先に読み直す (保存をやめていたら, バックエンドが以後は書かない).
      // 空や, 文字でないクリップボードは, 読めない
      loadConfig()
        .then((next) => {
          if (next.error !== null) return;
          setLoaded((prev) =>
            JSON.stringify(prev) === JSON.stringify(next) ? prev : next,
          );
        })
        .catch((e) => log.error("load_config failed", e))
        .then(readClipboard)
        .then((text) => importPasteHistory(text, save))
        .catch((e) => log.debug("import clipboard failed", e))
        .then(reload);
    };
    onFocus();
    window.addEventListener("focus", onFocus);
    const unlisten = onHistoryChanged(() => void reload());
    return () => {
      window.removeEventListener("focus", onFocus);
      unlisten.then((stop) => stop());
    };
  }, [save, reload]);

  const close = useCallback((): void => {
    quitApp().catch((e) => log.error("close failed", e));
  }, []);

  const remove = useCallback(
    (texts: string[]): void => {
      // 失敗しても消えていることがあるので, 読み直す
      removePasteHistory(texts, save as boolean)
        .catch((e) => log.error("remove_paste_history failed", e))
        .then(reload);
    },
    [save, reload],
  );

  if (loaded === null) return null;
  const keymap = buildKeymap(loaded.config.keybindings);

  const changeRecording = (next: boolean): void => {
    // 止めている間にコピーしたもの (パスワードなど) は, 再開しても取り込まない
    const skip = next
      ? readClipboard()
          // 読めないクリップボードは, 取り込まれることも無い
          .catch((e) => {
            log.debug("read clipboard failed", e);
            return null;
          })
          // 除外できなければ, 再開しない
          .then((text) =>
            text === null
              ? undefined
              : skipPasteHistory(text, loaded.config.savePasteHistory),
          )
      : Promise.resolve();
    skip
      .then(() => setPasteRecording(next))
      .then(() => setRecording(next))
      .catch((e) => log.error("set_paste_recording failed", e));
  };

  return (
    <main
      className={
        frameless ? "history-window history-frameless" : "history-window"
      }
    >
      {frameless && (
        <header className="history-header" data-tauri-drag-region>
          <span data-tauri-drag-region>{t("Clipboard history")}</span>
          <button aria-label={t("Close window")} onClick={close}>
            ×
          </button>
        </header>
      )}
      <PasteHistoryDialog
        entries={entries}
        defaults={loaded.config.pasteHistoryDefaults}
        recording={recording}
        onRecord={changeRecording}
        onAdd={(text) => {
          addPasteHistory(text, loaded.config.savePasteHistory)
            .catch((e) => log.error("add_paste_history failed", e))
            .then(reload);
        }}
        readClipboard={readClipboard}
        onRemove={remove}
        isPasteKey={(event) => shortcutAction(event, keymap)?.type === "paste"}
        onSelect={(text) => {
          pasteToWindow(owner, text).catch((e) =>
            log.error("paste to window failed", e),
          );
        }}
        onClear={() => {
          clearPasteHistory(loaded.config.savePasteHistory)
            .catch((e) => log.error("clear_paste_history failed", e))
            .then(reload);
        }}
        onClose={close}
      />
    </main>
  );
}
