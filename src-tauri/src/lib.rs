//! `rsterminal` バックエンドアプリケーションのコアライブラリ.
//!
//! Tauri アプリケーションの初期化, IPC ハンドラー (`commands` モジュール) の登録,
//! 疑似端末 (`pty` モジュール) の管理, およびイベントループの実行を管理します.

use tauri::Manager;

/// フロントエンドと通信する IPC コマンドを提供するモジュール.
pub mod commands;
/// 設定ファイルを読み込むモジュール.
pub mod config;
/// 管理者として, このアプリケーションをもう 1 つ起動するモジュール (Windows だけ).
pub mod elevate;
/// 画面の言語を、環境変数から決めるモジュール.
pub mod locale;
/// 標準エラー出力とログファイルへのログ出力を設定するモジュール.
pub mod logging;
/// ネイティブのメニューバーを作るモジュール (macOS のみ).
pub mod menu;
/// クリップボードの履歴を保存するモジュール.
pub mod paste_history;
/// Windows の PowerShell を探すモジュール.
pub mod powershell;
/// 端末の出力をファイルへ記録するモジュール (ログの記録).
pub mod session_log;
/// 疑似端末 (PTY) と, 起動するシェルを決める処理は, rs-editor と共通の crate (`rs-pty`) にある.
pub use rs_pty::{pty, shell};
/// ダウンロードした更新を, アプリが終わるときまで持つモジュール.
pub mod updater;
/// ウィンドウの大きさ・位置・最大化の状態を保存して復元するモジュール.
pub mod window_state;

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
            commands::pty::list_shells,
            commands::pty::list_admin_shells,
            commands::pty::write_pty,
            commands::pty::resize_pty,
            commands::pty::stop_pty,
            commands::session_log::start_log,
            commands::session_log::stop_log,
            commands::session_log::is_logging,
            commands::config::load_config,
            commands::paste_history::load_paste_history,
            commands::paste_history::add_paste_history,
            commands::paste_history::clear_paste_history,
            commands::paste_history::remove_paste_history,
            commands::paste_history::record_paste_history,
            commands::paste_history::paste_recording,
            commands::paste_history::set_paste_recording,
            commands::paste_history::import_paste_history,
            commands::paste_history::skip_paste_history,
            commands::window::open_history::<tauri::Wry>,
            locale::ui_language,
            commands::frontend_log::log_frontend_message,
            commands::window::new_window::<tauri::Wry>,
            commands::window::open_admin_window,
            commands::updater::download_update::<tauri::Wry>,
        ])
}

/// アプリケーションを起動して, イベントループを実行します.
///
/// ログは標準エラー出力とログファイルへ出します (`logging` モジュール). レベルは環境変数 `RUST_LOG` で変更できます.
///
/// # Panics
///
/// Tauri アプリケーションの初期化に失敗した場合.
// Tauri のイベントループを起動するもので, cargo test では検証できない.
#[cfg(not(tarpaulin_include))]
pub fn run() {
    // Wayland では, ウィンドウの位置を扱えない. 位置を記憶できるよう, XWayland (X11) で動かす.
    // GTK の初期化の前 (スレッドを作る前) に設定する.
    #[cfg(target_os = "linux")]
    window_state::prefer_x11();
    logging::init_logging();
    let specta = specta_builder();
    let builder = tauri::Builder::default();
    // メニューバーは, macOS だけに置く (アプリのメニューが標準の場所). ほかの OS では, 画面の「≡」から開く.
    #[cfg(target_os = "macos")]
    let builder = builder
        .menu(menu::build)
        .on_menu_event(|app, event| menu::on_event(app, event.id().as_ref()));
    // 管理者のプロセスでは, WebView のデータのディレクトリを変えるので, ウィンドウは `setup` で作る
    let initial_shell = elevate::InitialShell::from_args(std::env::args());
    let elevated = initial_shell
        .webview_data_directory(std::path::Path::new(""))
        .is_some();
    let mut context = tauri::generate_context!();
    if elevated {
        for window in &mut context.config_mut().app.windows {
            window.create = false;
        }
    }
    builder
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(updater::PendingUpdate::default())
        .manage(pty::PtyState::default())
        .manage(initial_shell)
        .manage(session_log::LogState::default())
        .manage(commands::window::WindowCounter::default())
        .manage(config::ConfigPath::default_location())
        .manage(paste_history::PasteHistory::default_location())
        .setup(move |app| {
            if elevated {
                for config in app.config().app.windows.clone() {
                    let builder = tauri::WebviewWindowBuilder::from_config(app, &config)?;
                    commands::window::build_window(app.handle(), builder)?;
                }
            }
            if let Some(window) = window_state::main_window(app) {
                window_state::restore(&window);
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // 貼り付ける先のウィンドウが無くなったら, 履歴のウィンドウも閉じる
            if let tauri::WindowEvent::Destroyed = event {
                let label = commands::window::history_label(window.label());
                if let Some(history) = window.get_webview_window(&label) {
                    if let Err(e) = history.close() {
                        log::warn!("Failed to close the history window: {e}");
                    }
                }
            }
            if let tauri::WindowEvent::CloseRequested { .. } = event {
                if let Some(window) = window_state::main_window(window) {
                    window_state::save(&window);
                }
            }
        })
        .invoke_handler(specta.invoke_handler())
        .build(context)
        .expect("error while building tauri application")
        .run(|app, event| {
            // macOS の Cmd+Q のように, ウィンドウを閉じる操作を経ずに終了する場合も保存する.
            if let tauri::RunEvent::ExitRequested { .. } = event {
                if let Some(window) = window_state::main_window(app) {
                    window_state::save(&window);
                }
            }
            // 全てのウィンドウが閉じた後に入れ替える. Windows では, ここでプロセスが終わる.
            if let tauri::RunEvent::Exit = event {
                app.state::<updater::PendingUpdate>().install();
            }
        });
}

#[cfg(test)]
#[path = "../tests/unit/test_lib.rs"]
mod tests;
