import React from "react";
import ReactDOM from "react-dom/client";
import log from "loglevel";
import App from "@/App";
import { initLanguage } from "@/i18n";
import { installLogForwarding } from "@/services/logForwarder";
import "@/App.css";

// デバッグ版 (npm run tauri:dev) はデバッグ以上, リリース版は情報以上を出す
log.setLevel(import.meta.env.DEV ? "debug" : "info");
// ログを, 開発者ツールのコンソールに加えて, バックエンドのログファイルにも残す
installLogForwarding();

// 画面の言語を、バックエンドから受け取ってから、描く
void initLanguage().then(() => {
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
});
