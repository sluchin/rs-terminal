import React from "react";
import ReactDOM from "react-dom/client";
import log from "loglevel";
import App from "@/App";
import HistoryApp from "@/HistoryApp";
import { windowLabel } from "@/services/tauriApi";
import { initLanguage } from "@/i18n";
import { installLogForwarding } from "@/services/logForwarder";
import "@/App.css";

// デバッグ版 (npm run tauri:dev) はデバッグ以上, リリース版は情報以上を出す
log.setLevel(import.meta.env.DEV ? "debug" : "info");
// ログを, 開発者ツールのコンソールに加えて, バックエンドのログファイルにも残す
installLogForwarding();

// WebView の標準の右クリックメニュー (再読み込みなど) は出さない. アプリのメニューは, それぞれの画面が出す.
document.addEventListener("contextmenu", (event) => event.preventDefault());

// クリップボードの履歴のウィンドウは, 名前が "history-" と貼り付ける先の名前
const owner = /^history-(.+)$/.exec(windowLabel())?.[1];

// 画面の言語を、バックエンドから受け取ってから、描く
void initLanguage().then(() => {
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      {owner === undefined ? <App /> : <HistoryApp owner={owner} />}
    </React.StrictMode>,
  );
});
