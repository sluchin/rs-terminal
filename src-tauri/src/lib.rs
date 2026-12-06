//! `rsterminal` バックエンドアプリケーションのコアライブラリ.
//!
//! Tauri アプリケーションの初期化, IPC ハンドラー (`commands` モジュール) の登録,
//! 疑似端末 (`pty` モジュール) の管理, およびイベントループの実行を管理します.

/// フロントエンドと通信する IPC コマンドを提供するモジュール.
pub mod commands;
/// 設定ファイルを読み込むモジュール.
pub mod config;
/// 疑似端末 (PTY) を起動して, 入出力とサイズ変更を扱うモジュール.
pub mod pty;

/// フロントエンドと通信する IPC コマンドの Specta ビルダーを構築します.
///
/// フロントエンドの型 (`src/bindings.ts`) は, このビルダーから作ります (`npm run bindings:generate`).
///
/// # Returns
///
/// 登録済みの全 IPC コマンドを含む [`tauri_specta::Builder`].
pub fn specta_builder() -> tauri_specta::Builder<tauri::Wry> {
    tauri_specta::Builder::<tauri::Wry>::new()
        // 失敗したコマンドは, エラー (文字列) で Promise を reject する
        .error_handling(tauri_specta::ErrorHandlingMode::Throw)
        .commands(tauri_specta::collect_commands![
            commands::pty::start_pty::<tauri::Wry>,
            commands::pty::write_pty,
            commands::pty::resize_pty,
            commands::pty::stop_pty,
            commands::config::load_config,
        ])
}

/// アプリケーションを起動して, イベントループを実行します.
///
/// ログレベルは環境変数 `RUST_LOG` で変更できます (既定は, デバッグ版はデバッグ以上, リリース版は情報以上).
///
/// # Panics
///
/// Tauri アプリケーションの実行に失敗した場合.
// Tauri のイベントループを起動するもので, cargo test では検証できない.
#[cfg(not(tarpaulin_include))]
pub fn run() {
    let default_level = if cfg!(debug_assertions) {
        "debug"
    } else {
        "info"
    };
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or(default_level))
        .init();
    log::info!("起動: rsterminal {}", env!("CARGO_PKG_VERSION"));
    let specta = specta_builder();
    tauri::Builder::default()
        .plugin(tauri_plugin_clipboard_manager::init())
        .manage(pty::PtyState::default())
        .manage(config::ConfigPath::default_location())
        .invoke_handler(specta.invoke_handler())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
#[path = "../tests/unit/test_lib.rs"]
mod tests;
