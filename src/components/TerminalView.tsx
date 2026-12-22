import {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
} from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { SearchAddon } from "@xterm/addon-search";
import log from "loglevel";
import ContextMenu from "@/components/ContextMenu";
import { ConfigContext } from "@/configContext";
import { PaneRegistryContext, type PaneHandle } from "@/paneRegistry";
import type { Config } from "@/services/tauriApi";
import {
  onPtyExit,
  onPtyOutput,
  readClipboard,
  resizePty,
  startPty,
  stopPty,
  writeClipboard,
  writePty,
} from "@/services/tauriApi";
import "@xterm/xterm/css/xterm.css";
import { t } from "@/i18n";

/** {@link TerminalView} の引数. */
export interface TerminalViewProps {
  /** 疑似端末の ID. 表示するあいだ, 変えない. */
  id: number;
  /** この画面で使うシェル. 無ければ, 設定のシェル. 表示するあいだ, 変えない. */
  shell?: string;
  /** キー入力を受ける画面か. そうなったら, 端末にフォーカスを移す. */
  active: boolean;
  /** 疑似端末の中のプロセスが終了したときに呼ぶ. */
  onExit: () => void;
  /** シェルなどが端末のタイトルを変えたときに, 新しいタイトルで呼ぶ. */
  onTitle: (title: string) => void;
}

/**
 * 端末 (xterm.js) を表示して, バックエンドの疑似端末とつなぐコンポーネント.
 *
 * 文字のフォントと大きさ, 配色は, 設定 ({@link ConfigContext}) に従う.
 * 検索の入力欄を持つ (キー操作の `find` で開く. Enter で次, Shift+Enter で前, Esc で閉じる).
 * 選んだ文字列のコピーと貼り付けは, キー操作 (`copy`, `paste`) で行う.
 * 表示したらシェルを起動し, キー入力を疑似端末へ送り, 疑似端末の出力を端末に書く.
 * 表示の大きさが変わったら, 端末と疑似端末の大きさを合わせる.
 * 消えるときに, 疑似端末を終了する.
 *
 * @param props - {@link TerminalViewProps}.
 * @returns 端末を載せる要素.
 */
export default function TerminalView({
  id,
  shell,
  active,
  onExit,
  onTitle,
}: TerminalViewProps): ReactElement {
  // 設定を読み込んだあとにだけ表示する (App が保証する)
  const config = useContext(ConfigContext) as Config;
  const registry = useContext(PaneRegistryContext);
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<SearchAddon | null>(null);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [regex, setRegex] = useState(false);
  // 検索を開く操作の回数. 開いたままでも, 入力欄にフォーカスを戻すために数える.
  const [findRequests, setFindRequests] = useState(0);
  const terminalRef = useRef<Terminal | null>(null);
  const handleRef = useRef<PaneHandle | null>(null);
  // 右クリックのメニュー. 開いた位置と, そのときにコピーできるか.
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    canCopy: boolean;
  } | null>(null);
  const onExitRef = useRef(onExit);
  // 端末を作るときの設定. 作ったあとの変更は, 下の別の effect で反映する (シェルは作り直さない).
  const configRef = useRef(config);
  // 大きさに合わせて, 端末と疑似端末の行数と桁数を直す.
  const refitRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    onExitRef.current = onExit;
  }, [onExit]);

  const onTitleRef = useRef(onTitle);
  useEffect(() => {
    onTitleRef.current = onTitle;
  }, [onTitle]);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  useEffect(() => {
    const container = containerRef.current as HTMLDivElement;
    const config = configRef.current;
    const terminal = new Terminal({
      fontFamily: config.fontFamily,
      fontSize: config.fontSize,
      scrollback: config.scrollback,
      theme: { background: config.background, foreground: config.foreground },
      cursorBlink: true,
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    const search = new SearchAddon();
    terminal.loadAddon(search);
    searchRef.current = search;
    terminal.open(container);
    fit.fit();
    terminalRef.current = terminal;
    // 入力ソースを切り替えた直後の確定は, WebKitGTK が compositionstart を出さないことがある.
    // このとき xterm.js は, 変換中のキー (keyCode 229) の分と compositionend の分で, 同じ文字列を 2 回送る.
    // 開始のない compositionend は, xterm.js より先に (祖先の捕捉の段階で) 止めて, キーの分だけを送らせる.
    // また, 入力欄に文字が残ると, キーの分の差分がずれて, 残った文字まで送り直す. 送ったあとは空にする.
    let composing = false;
    let processKey = false;
    // xterm.js の送信 (先に登録した setTimeout) より後に空にする. 次の変換が始まっていれば, 残す.
    const clearLater = (event: Event): void => {
      const textarea = event.target as HTMLTextAreaElement;
      setTimeout(() => {
        if (!composing) textarea.value = "";
      }, 0);
    };
    const onInput = (event: Event): void => {
      if (!(event as InputEvent).isComposing) clearLater(event);
    };
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      processKey = event.keyCode === 229;
    };
    const onCompositionStart = (): void => {
      composing = true;
    };
    const onCompositionEnd = (event: Event): void => {
      // キーの分が無いとき (keyCode 229 が来ていない) は, 文字を失わないように, そのまま渡す.
      if (!composing && processKey) event.stopPropagation();
      composing = false;
      clearLater(event);
    };
    container.addEventListener("input", onInput, true);
    container.addEventListener("keydown", onKeyDown, true);
    container.addEventListener("compositionstart", onCompositionStart, true);
    container.addEventListener("compositionend", onCompositionEnd, true);
    const handle: PaneHandle = {
      find: () => {
        setSearching(true);
        setFindRequests((count) => count + 1);
      },
      copy: async () => {
        const text = terminal.getSelection();
        if (text !== "") await writeClipboard(text);
      },
      paste: async () => {
        terminal.paste(await readClipboard());
      },
    };
    handleRef.current = handle;
    registry?.set(id, handle);

    // 開発時の StrictMode では, 作成と破棄が続けて起きる. 破棄のあとに届いた結果は捨てる.
    let disposed = false;
    const unlisteners: Array<() => void> = [];
    const keep = (unlisten: () => void): void => {
      if (disposed) {
        unlisten();
      } else {
        unlisteners.push(unlisten);
      }
    };

    const title = terminal.onTitleChange((text) => onTitleRef.current(text));
    const input = terminal.onData((data) => {
      writePty(id, data).catch((e) => log.error("write_pty failed", e));
    });
    // 出力を取りこぼさないよう, 受け取りの登録をしてから, シェルを起動する.
    const listening = Promise.all([
      onPtyOutput(id, (text) => terminal.write(text)).then(keep),
      onPtyExit(id, () => onExitRef.current()).then(keep),
    ]);
    listening
      // 受け取りの登録が終わる前に消えたときは, 起動しない (起動しても, 止める者がいない).
      .then(() => {
        if (!disposed)
          return startPty(id, terminal.rows, terminal.cols, shell ?? null);
      })
      .catch((e) => {
        log.error("start_pty failed", e);
        terminal.write(
          `\r\n[${t("Could not start: {error}", { error: String(e) })}]\r\n`,
        );
      });

    const refit = (): void => {
      // 非表示のタブ (display: none) では, FitAddon が "100%" を 100px と読み, 10 桁ほどに縮める.
      // 縮んだあいだの出力は崩れるので, 直さない. 表示に戻ると, ResizeObserver がもう一度呼ぶ.
      if (container.getClientRects().length === 0) return;
      fit.fit();
      resizePty(id, terminal.rows, terminal.cols).catch((e) =>
        log.debug("resize_pty failed", e),
      );
    };
    refitRef.current = refit;
    const observer = new ResizeObserver(refit);
    observer.observe(container);

    return () => {
      disposed = true;
      terminalRef.current = null;
      searchRef.current = null;
      handleRef.current = null;
      registry?.delete(id);
      observer.disconnect();
      container.removeEventListener("input", onInput, true);
      container.removeEventListener("keydown", onKeyDown, true);
      container.removeEventListener(
        "compositionstart",
        onCompositionStart,
        true,
      );
      container.removeEventListener("compositionend", onCompositionEnd, true);
      title.dispose();
      input.dispose();
      unlisteners.forEach((unlisten) => unlisten());
      stopPty(id).catch((e) => log.debug("stop_pty failed", e));
      terminal.dispose();
    };
  }, [id, shell, registry]);

  // 表示の設定を直したら, 動いているシェルはそのままで, 見た目だけ変える.
  useEffect(() => {
    const terminal = terminalRef.current as Terminal;
    terminal.options.fontFamily = config.fontFamily;
    terminal.options.fontSize = config.fontSize;
    terminal.options.scrollback = config.scrollback;
    terminal.options.theme = {
      background: config.background,
      foreground: config.foreground,
    };
    (refitRef.current as () => void)();
  }, [
    config.fontFamily,
    config.fontSize,
    config.scrollback,
    config.background,
    config.foreground,
  ]);

  useEffect(() => {
    if (active) terminalRef.current?.focus();
  }, [active]);

  useEffect(() => {
    if (findRequests > 0) {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    }
  }, [findRequests]);

  const closeSearch = (): void => {
    setSearching(false);
    searchRef.current?.clearDecorations();
    terminalRef.current?.focus();
  };

  /** 検索の方向と, 区別の設定で, 検索する. */
  const runSearch = (
    text: string,
    direction: "next" | "previous",
    options: { caseSensitive: boolean; regex: boolean; incremental?: boolean },
  ): void => {
    const search = searchRef.current;
    if (direction === "next") search?.findNext(text, options);
    else search?.findPrevious(text, options);
  };

  const find = (direction: "next" | "previous"): void =>
    runSearch(query, direction, { caseSensitive, regex });

  /** 区別の設定を切り替えて, 入力済みの文字列を, 設定し直して検索する. */
  const toggle = (name: "caseSensitive" | "regex"): void => {
    const next = {
      caseSensitive: name === "caseSensitive" ? !caseSensitive : caseSensitive,
      regex: name === "regex" ? !regex : regex,
    };
    setCaseSensitive(next.caseSensitive);
    setRegex(next.regex);
    if (query !== "") runSearch(query, "next", next);
  };

  const onSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "Escape") {
      closeSearch();
    } else if (event.key === "Enter" && query !== "") {
      find(event.shiftKey ? "previous" : "next");
    }
  };

  const onContextMenu = (event: MouseEvent<HTMLDivElement>): void => {
    event.preventDefault();
    setMenu({
      x: event.clientX,
      y: event.clientY,
      canCopy: (terminalRef.current as Terminal).getSelection() !== "",
    });
  };

  const closeMenu = useCallback(() => {
    setMenu(null);
    terminalRef.current?.focus();
  }, []);

  const report = (name: string) => (e: unknown) =>
    log.error(`${name} failed`, e);

  return (
    <div className="terminal-wrapper" onContextMenu={onContextMenu}>
      <div ref={containerRef} className="terminal-view" />
      {searching && (
        <div className="search-bar" role="search">
          <input
            ref={searchInputRef}
            aria-label={t("Search")}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              if (event.target.value !== "") {
                runSearch(event.target.value, "next", {
                  caseSensitive,
                  regex,
                  incremental: true,
                });
              }
            }}
            onKeyDown={onSearchKeyDown}
          />
          <button
            aria-label={t("Match case")}
            aria-pressed={caseSensitive}
            onClick={() => toggle("caseSensitive")}
          >
            Aa
          </button>
          <button
            aria-label={t("Regular expression")}
            aria-pressed={regex}
            onClick={() => toggle("regex")}
          >
            .*
          </button>
          <button
            aria-label={t("Find previous")}
            disabled={query === ""}
            onClick={() => find("previous")}
          >
            ↑
          </button>
          <button
            aria-label={t("Find next")}
            disabled={query === ""}
            onClick={() => find("next")}
          >
            ↓
          </button>
          <button aria-label={t("Close search")} onClick={closeSearch}>
            ×
          </button>
        </div>
      )}
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={closeMenu}
          items={[
            {
              label: t("Copy"),
              disabled: !menu.canCopy,
              onSelect: () =>
                void handleRef.current?.copy().catch(report("copy")),
            },
            {
              label: t("Paste"),
              onSelect: () =>
                void handleRef.current?.paste().catch(report("paste")),
            },
            {
              label: t("Search"),
              onSelect: () => handleRef.current?.find(),
            },
          ]}
        />
      )}
    </div>
  );
}
