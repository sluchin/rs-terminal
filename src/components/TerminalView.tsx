import { useEffect, useRef, type ReactElement } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import log from "loglevel";
import {
  onPtyExit,
  onPtyOutput,
  resizePty,
  startPty,
  stopPty,
  writePty,
} from "@/services/tauriApi";
import "@xterm/xterm/css/xterm.css";

/** 端末の文字の大きさ (px). */
const FONT_SIZE = 14;
/** 端末の色. */
const THEME = { background: "#181a20", foreground: "#e6e6e6" };
/** シェルが終了したときに, 端末に表示する文字列. */
const EXIT_MESSAGE = "\r\n[プロセスが終了しました]\r\n";

/**
 * 端末 (xterm.js) を表示して, バックエンドの疑似端末とつなぐコンポーネント.
 *
 * 表示したらシェルを起動し, キー入力を疑似端末へ送り, 疑似端末の出力を端末に書く.
 * 表示の大きさが変わったら, 端末と疑似端末の大きさを合わせる.
 * 消えるときに, 疑似端末を終了する.
 *
 * @returns 端末を載せる要素.
 */
export default function TerminalView(): ReactElement {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current as HTMLDivElement;
    const terminal = new Terminal({
      fontSize: FONT_SIZE,
      theme: THEME,
      cursorBlink: true,
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.open(container);
    fit.fit();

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
      writePty(data).catch((e) => log.error("write_pty failed", e));
    });
    onPtyOutput((text) => terminal.write(text)).then(keep);
    onPtyExit(() => terminal.write(EXIT_MESSAGE)).then(keep);
    startPty(terminal.rows, terminal.cols).catch((e) => {
      log.error("start_pty failed", e);
      terminal.write(`\r\n[起動に失敗しました: ${String(e)}]\r\n`);
    });

    const observer = new ResizeObserver(() => {
      fit.fit();
      resizePty(terminal.rows, terminal.cols).catch((e) =>
        log.debug("resize_pty failed", e),
      );
    });
    observer.observe(container);

    return () => {
      disposed = true;
      observer.disconnect();
      input.dispose();
      unlisteners.forEach((unlisten) => unlisten());
      stopPty().catch((e) => log.debug("stop_pty failed", e));
      terminal.dispose();
    };
  }, []);

  return <div ref={containerRef} className="terminal-view" />;
}
