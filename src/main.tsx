import React from "react";
import ReactDOM from "react-dom/client";
import log from "loglevel";
import App from "@/App";
import { installLogForwarding } from "@/services/logForwarder";
import "@/App.css";

// デバッグ版 (npm run tauri:dev) はデバッグ以上, リリース版は情報以上を出す
log.setLevel(import.meta.env.DEV ? "debug" : "info");
// ログを, 開発者ツールのコンソールに加えて, バックエンドのログファイルにも残す
installLogForwarding();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
