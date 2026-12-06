import { useContext, useEffect, useRef, type ReactElement } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import log from "loglevel";
import { ConfigContext } from "@/configContext";
import type { Config } from "@/services/tauriApi";
import {
  onPtyExit,
  onPtyOutput,
  resizePty,
  startPty,
  stopPty,
  writePty,
} from "@/services/tauriApi";
import "@xterm/xterm/css/xterm.css";

/** {@link TerminalView} の引数. */
export interface TerminalViewProps {
  /** 疑似端末の ID. 表示するあいだ, 変えない. */
  id: number;
  /** キー入力を受ける画面か. そうなったら, 端末にフォーカスを移す. */
  active: boolean;
  /** 疑似端末の中のプロセスが終了したときに呼ぶ. */
  onExit: () => void;
}

/**
 * 端末 (xterm.js) を表示して, バックエンドの疑似端末とつなぐコンポーネント.
 *
 * 文字のフォントと大きさ、配色は、設定 ({@link ConfigContext}) に従う.
 * 表示したらシェルを起動し, キー入力を疑似端末へ送り, 疑似端末の出力を端末に書く.
 * 表示の大きさが変わったら, 端末と疑似端末の大きさを合わせる.
 * 消えるときに, 疑似端末を終了する.
 *
 * @param props - {@link TerminalViewProps}.
 * @returns 端末を載せる要素.
 */
export default function TerminalView({
  id,
  active,
  onExit,
}: TerminalViewProps): ReactElement {
  // 設定を読み込んだあとにだけ表示する (App が保証する)
  const config = useContext(ConfigContext) as Config;
  const containerRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<Terminal | null>(null);
  const onExitRef = useRef(onExit);

  useEffect(() => {
    onExitRef.current = onExit;
  }, [onExit]);

  useEffect(() => {
    const container = containerRef.current as HTMLDivElement;
    const terminal = new Terminal({
      fontFamily: config.fontFamily,
      fontSize: config.fontSize,
      theme: { background: config.background, foreground: config.foreground },
      cursorBlink: true,
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.open(container);
    fit.fit();
    terminalRef.current = terminal;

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
        if (!disposed) return startPty(id, terminal.rows, terminal.cols);
      })
      .catch((e) => {
        log.error("start_pty failed", e);
        terminal.write(`\r\n[起動に失敗しました: ${String(e)}]\r\n`);
      });

    const observer = new ResizeObserver(() => {
      fit.fit();
      resizePty(id, terminal.rows, terminal.cols).catch((e) =>
        log.debug("resize_pty failed", e),
      );
    });
    observer.observe(container);

    return () => {
      disposed = true;
      terminalRef.current = null;
      observer.disconnect();
      input.dispose();
      unlisteners.forEach((unlisten) => unlisten());
      stopPty(id).catch((e) => log.debug("stop_pty failed", e));
      terminal.dispose();
    };
  }, [id, config]);

  useEffect(() => {
    if (active) terminalRef.current?.focus();
  }, [active]);

  return <div ref={containerRef} className="terminal-view" />;
}
