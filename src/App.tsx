import type { ReactElement } from "react";
import TerminalView from "@/components/TerminalView";

/**
 * アプリケーションのルートコンポーネント.
 *
 * ウィンドウ全体に, 端末を 1 つ表示します.
 *
 * @returns 端末を含む画面.
 */
export default function App(): ReactElement {
  return (
    <main className="app">
      <TerminalView />
    </main>
  );
}
