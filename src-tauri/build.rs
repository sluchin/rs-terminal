//! ビルドスクリプト. Tauri のビルド (設定・権限・アイコンなど) を行います.

/// フロントエンドから呼べる, アプリ独自の IPC コマンド (`lib.rs` の `run` と同じもの).
///
/// ここに書いたコマンドには, 権限 `allow-<コマンド名 (`_` を `-` にしたもの)>` が作られます.
/// 呼べるのは, `capabilities/default.json` で許可したコマンドだけです (書き忘れると, 実行時に拒否される).
const COMMANDS: &[&str] = &[
    "start_pty",
    "list_shells",
    "list_admin_shells",
    "write_pty",
    "resize_pty",
    "stop_pty",
    "load_config",
    "ui_language",
    "log_frontend_message",
    "new_window",
    "open_admin_window",
    "start_log",
    "stop_log",
    "is_logging",
    "load_paste_history",
    "add_paste_history",
    "clear_paste_history",
    "remove_paste_history",
    "record_paste_history",
    "paste_recording",
    "set_paste_recording",
    "import_paste_history",
    "skip_paste_history",
    "open_history",
    "download_update",
];

fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(COMMANDS)),
    )
    .expect("failed to run tauri-build");
}
