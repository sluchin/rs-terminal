//! `rsterminal` バックエンドアプリケーションのコアライブラリ.
//!
//! Tauri アプリケーションの初期化, IPC ハンドラー (`commands` モジュール) の登録,
//! 疑似端末 (`pty` モジュール) の管理, およびイベントループの実行を管理します.

/// フロントエンドと通信する IPC コマンドを提供するモジュール.
pub mod commands;
/// 疑似端末 (PTY) を起動して, 入出力とサイズ変更を扱うモジュール.
pub mod pty;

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
    tauri::Builder::default()
        .manage(pty::PtyState::default())
        .invoke_handler(tauri::generate_handler![
            commands::pty::start_pty,
            commands::pty::write_pty,
            commands::pty::resize_pty,
            commands::pty::stop_pty,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
