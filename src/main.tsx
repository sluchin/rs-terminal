import React from "react";
import ReactDOM from "react-dom/client";
import log from "loglevel";
import App from "@/App";
import "@/App.css";

// デバッグ版 (npm run tauri:dev) はデバッグ以上, リリース版は情報以上を出す
log.setLevel(import.meta.env.DEV ? "debug" : "info");

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
