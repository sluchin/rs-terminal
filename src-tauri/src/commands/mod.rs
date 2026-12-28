//! フロントエンドから呼ぶ IPC コマンド (`#[tauri::command]`) の集まり.

/// 設定を読み込むコマンド.
pub mod config;
/// フロントエンドのログを, バックエンドのログとして記録するコマンド.
pub mod frontend_log;
/// クリップボードの履歴を, 読み書きするコマンド.
pub mod paste_history;
/// 疑似端末の起動・入力・サイズ変更・終了のコマンド.
pub mod pty;
/// 端末の出力の記録 (ログ) を, 始める・止めるコマンド.
pub mod session_log;
/// 新しいリリースをダウンロードするコマンド.
pub mod updater;
/// 新しいウィンドウを開くコマンド.
pub mod window;
