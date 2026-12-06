//! フロントエンドから呼ぶ IPC コマンド (`#[tauri::command]`) の集まり.

/// 設定を読み込むコマンド.
pub mod config;
/// 疑似端末の起動・入力・サイズ変更・終了のコマンド.
pub mod pty;
