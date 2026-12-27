import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useState,
  type ReactElement,
} from "react";
import log from "loglevel";
import AboutDialog from "@/components/AboutDialog";
import AppMenu from "@/components/AppMenu";
import PaneTree from "@/components/PaneTree";
import PasteHistoryDialog from "@/components/PasteHistoryDialog";
import UpdateNotice from "@/components/UpdateNotice";
import TabBar from "@/components/TabBar";
import { ConfigContext } from "@/configContext";
import { defaultLogName } from "@/logFile";
import {
  buildKeymap,
  isPaneCommand,
  shortcutAction,
  shortcutLabel,
} from "@/keymap";
import { PaneRegistryContext, type PaneRegistry } from "@/paneRegistry";
import {
  createLayoutState,
  idBaseFor,
  layoutReducer,
  leaves,
  type Tab,
} from "@/layout";
import {
  addPasteHistory,
  chooseLogFile,
  clearPasteHistory,
  getAppInfo,
  isLogging,
  listShells,
  loadConfig,
  loadPasteHistory,
  newWindow,
  onAboutRequested,
  pasteRecording,
  setPasteRecording,
  quitApp,
  readClipboard,
  removePasteHistory,
  startLog,
  stopLog,
  type AppInfo,
  type ConfigResult,
  type ShellChoice,
  windowLabel,
} from "@/services/tauriApi";
import { t, translateMessage } from "@/i18n";

/**
 * アプリケーションのルートコンポーネント.
 *
 * 設定を読み込んでから, タブの一覧と, タブごとに分割した端末を表示する.
 * 見えていないタブの端末も, 消さずに残す. キーの割り当ては, 設定の `keybindings` で決める ({@link buildKeymap}).
 * 設定ファイルを読めなかったときと, 解釈できないキーの割り当てがあったときは, 理由を上に表示する.
 *
 * @returns 画面全体.
 */
export default function App(): ReactElement | null {
  const [state, dispatch] = useReducer(
    layoutReducer,
    // 疑似端末の ID は, 全ウィンドウで共有するので, ウィンドウごとに範囲を分ける.
    idBaseFor(windowLabel()),
    createLayoutState,
  );
  const [loaded, setLoaded] = useState<ConfigResult | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  // 閉じたメッセージ. 別のメッセージになったら, また表示する.
  const [dismissed, setDismissed] = useState<string | null>(null);
  // 新しいタブで選べるシェル (右クリックのメニュー). 取れなくても, 既定のシェルで使える.
  const [shells, setShells] = useState<ShellChoice[]>([]);
  // 端末が登録する, 画面ごとの処理 (コピー, 貼り付け, 検索). 作り直さない.
  const [registry] = useState<PaneRegistry>(() => new Map());
  // 画面 (端末) ごとのタイトル. シェルが OSC 0/2 で送ったもの. タブの名前に使う.
  const [titles, setTitles] = useState<Record<number, string>>({});

  // 選んでいる画面の出力を, ファイルへ記録中か. メニューを開くたびに調べ直す.
  const [logging, setLogging] = useState(false);
  // ログの開始や停止に失敗した理由. 閉じるまで上に表示する.
  const [logError, setLogError] = useState<string | null>(null);

  // 「〜について」のダイアログに出す, アプリの名前とバージョン. null なら, ダイアログを出さない.
  const [about, setAbout] = useState<AppInfo | null>(null);

  // 貼り付けの履歴のダイアログに出す文字列. null なら, ダイアログを出さない.
  const [history, setHistory] = useState<readonly string[] | null>(null);

  // 貼り付けを記録するかどうか (履歴のダイアログのチェック).
  const [recording, setRecording] = useState(true);

  const savePasteHistory = loaded?.config.savePasteHistory ?? true;
  // 履歴を読んで, 文字列があれば足してから, ダイアログに出す.
  const refreshHistory = useCallback(
    async (text: string | null): Promise<void> => {
      if (text !== null) {
        await addPasteHistory(text, savePasteHistory).catch((e) =>
          log.error("add_paste_history failed", e),
        );
      }
      await loadPasteHistory(savePasteHistory)
        .then(setHistory)
        .catch((e) => log.error("load_paste_history failed", e));
    },
    [savePasteHistory],
  );

  // 記録するかどうかを読んで, ダイアログを出す.
  const showHistory = useCallback((): void => {
    pasteRecording()
      .then(setRecording)
      .catch((e) => log.error("paste_recording failed", e))
      .then(() => refreshHistory(null));
  }, [refreshHistory]);

  // 記録するかどうかを変える.
  const changeRecording = (next: boolean): void => {
    setPasteRecording(next)
      .then(() => setRecording(next))
      .catch((e) => log.error("set_paste_recording failed", e));
  };

  // 名前とバージョンを読んで, 「〜について」のダイアログを出す.
  const showAbout = useCallback((): void => {
    getAppInfo()
      .then(setAbout)
      .catch((e) => log.error("get app info failed", e));
  }, []);

  // macOS のメニューバーの「〜について」が選ばれたら, ダイアログを出す.
  useEffect(() => {
    const unlisten = onAboutRequested(showAbout);
    return () => {
      unlisten.then((stop) => stop());
    };
  }, [showAbout]);

  useEffect(() => {
    loadConfig()
      .then(setLoaded)
      .catch((e) => {
        log.error("load_config failed", e);
        setFailure(String(e));
      });
  }, []);

  // 設定ファイルを直したあと, ウィンドウに戻ったときに, 読み直して反映する.
  useEffect(() => {
    const reload = (): void => {
      loadConfig()
        .then((next) =>
          setLoaded((prev) => {
            if (prev === null) return next;
            // 読めなかったときは, 使っていた設定のまま, 理由だけ知らせる
            if (next.error !== null) {
              return { config: prev.config, error: next.error };
            }
            // 変わっていなければ, 作り直さない
            return JSON.stringify(prev) === JSON.stringify(next) ? prev : next;
          }),
        )
        .catch((e) => log.error("load_config failed", e));
    };
    window.addEventListener("focus", reload);
    return () => window.removeEventListener("focus", reload);
  }, []);

  useEffect(() => {
    listShells()
      .then(setShells)
      .catch((e) => log.error("list_shells failed", e));
  }, []);

  const keymap = useMemo(
    () => (loaded === null ? null : buildKeymap(loaded.config.keybindings)),
    [loaded],
  );

  useEffect(() => {
    // 履歴を開いているあいだは, 後ろの画面を操作しない.
    if (keymap === null || history !== null) return;
    // 端末 (xterm.js) より先に受け取り, 割り当てたキーは端末へ渡さない.
    const onKeyDown = (event: KeyboardEvent): void => {
      const action = shortcutAction(event, keymap);
      if (action) {
        event.preventDefault();
        event.stopPropagation();
        if (action.type === "pasteHistory") {
          showHistory();
        } else if (isPaneCommand(action)) {
          // 選んでいる画面だけに届ける. 非同期の失敗 (クリップボードなど) は, 端末が記録する.
          const tab = state.tabs.find((t) => t.id === state.activeTabId) as Tab;
          void registry.get(tab.activePane)?.[action.type]();
        } else {
          dispatch(action);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [keymap, state, registry, history, showHistory]);

  /**
   * 画面のシェルが終わったとき. 最後の 1 つなら, ウィンドウごと終了して, それ以外は, その画面を閉じる.
   *
   * @param paneId - シェルが終わった画面の ID.
   */
  const exitPane = (paneId: number): void => {
    const onlyPane =
      state.tabs.length === 1 && leaves(state.tabs[0].root).length === 1;
    if (onlyPane) {
      quitApp().catch((e) => log.error("quit failed", e));
    } else {
      dispatch({ type: "closePane", paneId });
    }
  };

  /** 選んでいる画面の ID. */
  const activePaneId = (): number =>
    (state.tabs.find((t) => t.id === state.activeTabId) as Tab).activePane;

  /** タブの選んでいる画面の ID. */
  const paneOf = (tabId: number): number =>
    (state.tabs.find((t) => t.id === tabId) as Tab).activePane;

  /** 履歴のダイアログを閉じて, 端末に戻る. */
  const closeHistory = (): void => {
    setHistory(null);
    registry.get(activePaneId())?.focus();
  };

  /** 選んでいる画面が, 出力を記録中かを調べ直す (メニューを開くとき). */
  const refreshLogging = (): void => {
    isLogging(activePaneId())
      .then(setLogging)
      .catch((e) => log.error("is_logging failed", e));
  };

  /**
   * 選んでいる画面の記録を, 始める (保存の画面でファイルを選ぶ) か, 止める.
   * 失敗したら, 理由を上に表示する.
   */
  const toggleLog = (): void => {
    const id = activePaneId();
    const run = logging
      ? stopLog(id).then(() => setLogging(false))
      : chooseLogFile(defaultLogName(new Date())).then(async (path) => {
          if (path === null) return;
          await startLog(id, path);
          setLogging(true);
        });
    run.catch((e) => {
      log.error("toggle log failed", e);
      setLogError(String(e));
    });
  };

  if (failure !== null) {
    return (
      <main className="app">
        <div role="alert" className="config-error">
          {t("Could not load the config: {error}", {
            error: translateMessage(failure),
          })}
        </div>
      </main>
    );
  }
  if (loaded === null || keymap === null) return null;

  const messages = [
    ...(loaded.error === null ? [] : [loaded.error]),
    ...keymap.errors,
  ];
  const messageKey = messages.join("\n");

  return (
    <ConfigContext.Provider value={loaded.config}>
      <PaneRegistryContext.Provider value={registry}>
        <main className="app" style={{ background: loaded.config.background }}>
          {messages.length > 0 && dismissed !== messageKey && (
            <div role="alert" className="config-error">
              <div>
                {messages.map((message) => (
                  <div key={message}>{translateMessage(message)}</div>
                ))}
              </div>
              <button onClick={() => setDismissed(messageKey)}>
                {t("Close")}
              </button>
            </div>
          )}
          <UpdateNotice enabled={loaded.config.checkForUpdates} />
          {logError !== null && (
            <div role="alert" className="config-error">
              <div>
                {t("Could not record the log: {error}", {
                  error: translateMessage(logError),
                })}
              </div>
              <button onClick={() => setLogError(null)}>{t("Close")}</button>
            </div>
          )}
          <TabBar
            tabs={state.tabs.map((tab) => ({
              id: tab.id,
              name: tab.name,
              title: titles[tab.activePane],
            }))}
            activeId={state.activeTabId}
            onSelect={(tabId) => dispatch({ type: "selectTab", tabId })}
            onPaneAction={(tabId, action) => {
              dispatch({ type: "selectTab", tabId });
              const handle = registry.get(paneOf(tabId));
              void handle?.[action]();
              // 検索は, 入力欄にフォーカスを移す
              if (action !== "find") handle?.focus();
            }}
            hasSelection={(tabId) =>
              registry.get(paneOf(tabId))?.hasSelection() ?? false
            }
            shortcuts={{
              find: shortcutLabel(loaded.config.keybindings.find),
              copy: shortcutLabel(loaded.config.keybindings.copy),
              paste: shortcutLabel(loaded.config.keybindings.paste),
            }}
            onClose={(tabId) => dispatch({ type: "closeTab", tabId })}
            onRename={(tabId, name) =>
              dispatch({ type: "renameTab", tabId, name })
            }
            onCloseOthers={(tabId) =>
              dispatch({ type: "closeOtherTabs", tabId })
            }
            onNew={() => dispatch({ type: "newTab" })}
            onNewWithShell={(shell) => dispatch({ type: "newTab", shell })}
            shells={shells}
            onMove={(tabId, toIndex) =>
              dispatch({ type: "moveTab", tabId, toIndex })
            }
            trailing={
              <AppMenu
                onNewTab={() => dispatch({ type: "newTab" })}
                onHistory={showHistory}
                onNewWindow={() =>
                  newWindow().catch((e) => log.error("new window failed", e))
                }
                onToggleLog={toggleLog}
                logging={logging}
                onOpen={refreshLogging}
                onAbout={showAbout}
              />
            }
          />
          <div className="tab-panels">
            {state.tabs.map((tab) => (
              <div
                key={tab.id}
                className={
                  tab.id === state.activeTabId
                    ? "tab-panel tab-panel-active"
                    : "tab-panel"
                }
              >
                <PaneTree
                  node={tab.root}
                  activePane={
                    tab.id === state.activeTabId ? tab.activePane : null
                  }
                  onFocus={(paneId) => dispatch({ type: "selectPane", paneId })}
                  onExit={(paneId) => exitPane(paneId)}
                  onTitle={(paneId, title) =>
                    setTitles((current) => ({ ...current, [paneId]: title }))
                  }
                  onResize={(path, ratio) =>
                    dispatch({ type: "resize", tabId: tab.id, path, ratio })
                  }
                />
              </div>
            ))}
          </div>
          {history !== null && (
            <PasteHistoryDialog
              entries={history}
              defaults={loaded.config.pasteHistoryDefaults}
              recording={recording}
              onRecord={changeRecording}
              onAdd={(text) => void refreshHistory(text)}
              readClipboard={readClipboard}
              onRemove={(texts) => {
                removePasteHistory(texts, savePasteHistory)
                  .then(() => refreshHistory(null))
                  .catch((e) => log.error("remove_paste_history failed", e));
              }}
              isPasteKey={(event) =>
                shortcutAction(event, keymap)?.type === "paste"
              }
              onSelect={(text) => {
                setHistory(null);
                registry.get(activePaneId())?.pasteText(text);
              }}
              onClear={() => {
                clearPasteHistory()
                  .then(() => setHistory([]))
                  .catch((e) => log.error("clear_paste_history failed", e));
              }}
              onClose={closeHistory}
            />
          )}
          {about !== null && (
            <AboutDialog info={about} onClose={() => setAbout(null)} />
          )}
        </main>
      </PaneRegistryContext.Provider>
    </ConfigContext.Provider>
  );
}
