import {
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
import { WebLinksAddon } from "@xterm/addon-web-links";
import { WebglAddon } from "@xterm/addon-webgl";
import { openUrl } from "@tauri-apps/plugin-opener";
import log from "loglevel";
import { ConfigContext } from "@/configContext";
import { installImeMonitor } from "@/imeMonitor";
import { installImeWorkaround } from "@/imeWorkaround";
import { PaneRegistryContext, type PaneHandle } from "@/paneRegistry";
import type { Config } from "@/services/tauriApi";
import {
  importPasteHistory,
  recordPasteHistory,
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
import { t, translateMessage } from "@/i18n";

/** これより大きく動かしたら, ドラッグとみなす (px). */
const DRAG_DISTANCE = 4;
/** アプリがクリップボードへコピーするのを待つ時間 (ミリ秒). */
const APP_COPY_DELAY = 300;

/**
 * 「リセット」で端末に与える指示. 順に, スクロールする範囲 (カーソルの位置は保つ), 文字集合,
 * 色と属性, カーソルの表示, マウスとフォーカスの通知, 貼り付けの囲み, 矢印とテンキー, 原点, 挿入,
 * 折り返し, 代替画面.
 */
const RESET =
  "\x1b7\x1b[r\x1b8\x1b(B\x1b)B\x0f\x1b[0m\x1b[?25h" +
  "\x1b[?1000l\x1b[?1002l\x1b[?1003l\x1b[?1004l\x1b[?1005l\x1b[?1006l\x1b[?2004l" +
  "\x1b[?1l\x1b>\x1b[?6l\x1b[4l\x1b[?7h\x1b[?1049l";

/** リンクを開くキー (Ctrl, macOS は Cmd) を押しているか. */
function opensLink(event: globalThis.MouseEvent): boolean {
  return event.ctrlKey || event.metaKey;
}

/** リンクを, 既定のブラウザーで開く. */
function openLink(url: string): void {
  openUrl(url).catch((e) => log.error("open_url failed", e));
}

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
 * 既定では, Tera Term と同じく, 右クリックで貼り付け (設定の `rightClickPaste`),
 * マウスで選んでボタンを放したときにコピーする (設定の `copyOnSelect`).
 * http と https のリンクは, Ctrl+クリック (macOS は Cmd+クリック) で開く.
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
  // マウスが乗っているリンクの URL. リンクの上でなければ null.
  const linkRef = useRef<string | null>(null);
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
    // リンクは, 行き先が分かるよう, 乗せているあいだ URL を出す (OSC 8 のリンクは, 文字と URL が違いうる).
    const hover = (_event: globalThis.MouseEvent, url: string): void => {
      linkRef.current = url;
      container.title = url;
    };
    const leave = (): void => {
      linkRef.current = null;
      container.removeAttribute("title");
    };
    // 誤って開かないよう, Ctrl か Cmd を押した左クリックでだけ開く (`detail` は, 続けて押した回数で,
    // 続けて押しても 1 回だけ開く).
    const activate = (event: globalThis.MouseEvent, url: string): void => {
      if (event.button === 0 && event.detail === 1 && opensLink(event)) {
        openLink(url);
      }
    };
    const terminal = new Terminal({
      linkHandler: { activate, hover, leave },
      // 右クリックは貼り付けに使うので, 単語は選ばない (macOS の既定は選ぶ).
      rightClickSelectsWord: false,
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
    terminal.loadAddon(new WebLinksAddon(activate, { hover, leave }));
    terminal.open(container);
    // 描画は WebGL で速くする. 使えない環境や, コンテキストを失ったときは, xterm.js の DOM 描画に戻る.
    try {
      const webgl = new WebglAddon();
      webgl.onContextLoss(() => {
        log.warn("WebGL context lost, using the DOM renderer");
        webgl.dispose();
      });
      terminal.loadAddon(webgl);
      log.info("WebGL renderer enabled");
    } catch (e) {
      log.warn("WebGL renderer is not available", e);
    }
    fit.fit();
    terminalRef.current = terminal;
    // 右ボタンは貼り付けに使う. アプリ (Claude Code など) がマウスの通知を求めていても渡さない.
    // 渡すと, アプリの側でも貼り付けて, 2 回入力されることがある.
    const keepRightButton = (event: globalThis.MouseEvent): void => {
      if (event.button === 2 && configRef.current.rightClickPaste) {
        event.stopPropagation();
      }
    };
    container.addEventListener("mousedown", keepRightButton, true);
    // 選んで放したらコピーする. 検索も一致した所を選ぶので, 選択の変化ではなく, マウスの操作で決める.
    // 端末の外で放すこともあるので, 放すほうは window で受ける (xterm.js が選択を確定したあとになる).
    let selecting: { x: number; y: number } | null = null;
    let reading: number | undefined;
    const startSelecting = (event: globalThis.MouseEvent): void => {
      if (event.button === 0)
        selecting = { x: event.clientX, y: event.clientY };
    };
    // マウスを使うアプリ (Claude Code など) は, 自分で選んで, クリップボードへ直接コピーする.
    // ドラッグかダブルクリックのあと, コピーが済むのを待って読み, 履歴に入れる.
    const rememberAppCopy = (
      from: { x: number; y: number },
      event: globalThis.MouseEvent,
    ): void => {
      if (terminal.modes.mouseTrackingMode === "none") return;
      if (terminal.getSelection() !== "") return;
      const moved = Math.hypot(event.clientX - from.x, event.clientY - from.y);
      if (moved < DRAG_DISTANCE && event.detail < 2) return;
      window.clearTimeout(reading);
      reading = window.setTimeout(() => {
        // アプリがコピーしたとは限らないので, 削除した内容は戻さない取り込みにする
        readClipboard()
          .then((text) =>
            importPasteHistory(text, configRef.current.savePasteHistory),
          )
          .catch((e) => log.debug("read clipboard failed", e));
      }, APP_COPY_DELAY);
    };
    const copySelected = (event: globalThis.MouseEvent): void => {
      if (selecting === null || event.button !== 0) return;
      const from = selecting;
      selecting = null;
      rememberAppCopy(from, event);
      if (!configRef.current.copyOnSelect) return;
      // リンクを開くクリックでは, 単語を選んでも, コピーしない.
      if (opensLink(event) && linkRef.current !== null) return;
      handle.copy().catch((e) => log.error("copy failed", e));
    };
    // アプリがマウスを使うなかの Shift での選択は, xterm.js が伝播を止めるので, キャプチャで受ける.
    container.addEventListener("mousedown", startSelecting, true);
    window.addEventListener("mouseup", copySelected);
    // 監視は, 対応がイベントを止めても受け取れるように, 同じ要素に付ける.
    const monitor = installImeMonitor(container);
    const removeWorkaround = installImeWorkaround(
      container,
      () => configRef.current.imeWorkaround,
    );
    const remember = (text: string): void => {
      recordPasteHistory(text, configRef.current.savePasteHistory).catch((e) =>
        log.error("record_paste_history failed", e),
      );
    };
    const handle: PaneHandle = {
      find: () => {
        setSearching(true);
        setFindRequests((count) => count + 1);
      },
      copy: async () => {
        const text = terminal.getSelection();
        if (text === "") return;
        await writeClipboard(text);
        remember(text);
      },
      paste: async () => {
        const text = await readClipboard();
        remember(text);
        terminal.paste(text);
      },
      hasSelection: () => terminal.hasSelection(),
      clearSelection: () => terminal.clearSelection(),
      // 画面の文字は残して, プログラムが変えた状態を元に戻す.
      reset: () => terminal.write(RESET),
      resetAndClear: () => terminal.reset(),
      selectAll: () => {
        // 末尾の空の行は, 選ばない. 選ぶと, 貼り付けたときに改行が続く.
        const buffer = terminal.buffer.active;
        let last = buffer.length - 1;
        while (
          last >= 0 &&
          !buffer.getLine(last)?.translateToString(true).trim()
        ) {
          last -= 1;
        }
        if (last < 0) {
          terminal.clearSelection();
          return;
        }
        terminal.selectLines(0, last);
        if (configRef.current.copyOnSelect) {
          handle.copy().catch((e) => log.error("copy failed", e));
        }
      },
      pasteText: (text) => {
        terminal.focus();
        terminal.paste(text);
      },
      focus: () => terminal.focus(),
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
      monitor.sent(data);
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
          `\r\n[${t("Could not start: {error}", { error: translateMessage(String(e)) })}]\r\n`,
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
      container.removeEventListener("mousedown", keepRightButton, true);
      container.removeEventListener("mousedown", startSelecting, true);
      window.removeEventListener("mouseup", copySelected);
      window.clearTimeout(reading);
      leave();
      removeWorkaround();
      monitor.dispose();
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
    if (!config.rightClickPaste) return;
    terminalRef.current?.focus();
    handleRef.current?.paste().catch((e) => log.error("paste failed", e));
  };

  return (
    <div className="terminal-wrapper">
      <div
        ref={containerRef}
        className="terminal-view"
        onContextMenu={onContextMenu}
      />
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
    </div>
  );
}
