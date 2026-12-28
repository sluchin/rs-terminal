//! 新しいウィンドウを開くコマンド.

use std::sync::atomic::{AtomicU32, Ordering};

use std::path::Path;

use tauri::{AppHandle, Manager, Runtime, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::elevate::{run_as_admin, Elevated, InitialShell, RunAsAdmin, SHELL};

/// 最初のウィンドウの名前 (`tauri.conf.json` の設定のとおり).
pub const MAIN_LABEL: &str = "main";

/// 新しいウィンドウに付ける名前の番号を数える. 最初のウィンドウを 1 番として, 2 番から振る.
///
/// 名前は `w2`, `w3`, ... になる. フロントエンドは, この番号から疑似端末の ID の基準を決める
/// (ウィンドウが違っても, ID が重ならないようにする).
pub struct WindowCounter(AtomicU32);

impl Default for WindowCounter {
    fn default() -> Self {
        Self(AtomicU32::new(2))
    }
}

impl WindowCounter {
    /// 次のウィンドウの名前を返して, 番号を 1 つ進める.
    ///
    /// # Returns
    ///
    /// `w` に番号を付けた名前 (`w2`, `w3`, ...).
    pub fn next_label(&self) -> String {
        format!("w{}", self.0.fetch_add(1, Ordering::Relaxed))
    }
}

/// WebView のデータのディレクトリを選んで, ウィンドウを作ります.
///
/// 管理者のプロセスでは, 別のディレクトリを使う ([`InitialShell::webview_data_directory`]).
///
/// # Arguments
///
/// * `app` - アプリケーションのハンドル.
/// * `builder` - 作るウィンドウ.
///
/// # Errors
///
/// 作成に失敗したとき.
// ウィンドウの作成は Tauri のランタイムが要るので, cargo test では検証できない.
#[cfg(not(tarpaulin_include))]
pub fn build_window<R: Runtime, M: Manager<R>>(
    app: &AppHandle<R>,
    mut builder: WebviewWindowBuilder<'_, R, M>,
) -> tauri::Result<()> {
    let local = app.path().app_local_data_dir()?;
    if let Some(directory) = app.state::<InitialShell>().webview_data_directory(&local) {
        builder = builder.data_directory(directory);
    }
    builder.build().map(|_| ())
}

/// 新しいウィンドウを開きます. 大きさなどは, 最初のウィンドウと同じ設定 (`tauri.conf.json`) です.
///
/// ウィンドウの作成は, 同期のコマンドの中では行えない (Windows で止まることがある) ので, 非同期にしています.
///
/// # Arguments
///
/// * `app` - アプリケーションのハンドル.
/// * `counter` - ウィンドウの名前の番号.
///
/// # Returns
///
/// 成功した場合は [`Ok`]. 設定が無いか, 作成に失敗した場合は, 理由の文字列.
// ウィンドウの作成は Tauri のランタイムが要るので, cargo test では検証できない.
#[cfg(not(tarpaulin_include))]
#[tauri::command]
#[specta::specta]
pub async fn new_window<R: Runtime>(
    app: AppHandle<R>,
    counter: State<'_, WindowCounter>,
) -> Result<(), String> {
    let mut config = app
        .config()
        .app
        .windows
        .first()
        .cloned()
        .ok_or_else(|| "no window config".to_string())?;
    config.label = counter.next_label();
    log::info!("Opening a new window: label={}", config.label);
    WebviewWindowBuilder::from_config(&app, &config)
        .and_then(|builder| build_window(&app, builder))
        .map_err(|e| e.to_string())
}

/// 管理者として, 選んだシェルで, このアプリケーションをもう 1 つ起動します (Windows だけ).
///
/// 確認の画面 (UAC) を待つあいだ, 画面を止めないように, 非同期にしています.
///
/// # Arguments
///
/// * `shell` - 最初のタブで使うシェル ([`crate::commands::pty::list_admin_shells`] が返した値).
///
/// # Returns
///
/// 起動したら `true`, 確認の画面でやめたら `false`. 起動できなければ, 理由の文字列.
// OS の確認の画面を出すので, cargo test では検証できない (`open_admin` を確かめている).
#[cfg(not(tarpaulin_include))]
#[tauri::command]
#[specta::specta]
pub async fn open_admin_window(shell: String) -> Result<bool, String> {
    let program = std::env::current_exe().map_err(|e| e.to_string())?;
    open_admin(&program, &shell, run_as_admin)
}

/// 管理者として, `program` を `shell` で起動します.
///
/// # Arguments
///
/// * `program` - このアプリケーションの実行ファイル.
/// * `shell` - 最初のタブで使うシェル.
/// * `run` - 管理者としてプログラムを起動する関数.
///
/// # Returns
///
/// 起動したら `true`, 確認の画面でやめたら `false`. 起動できなければ, 理由の文字列.
pub fn open_admin(program: &Path, shell: &str, run: RunAsAdmin) -> Result<bool, String> {
    log::info!("Opening an administrator window: shell={shell}");
    run(program, &[SHELL, shell]).map(|elevated| elevated == Elevated::Started)
}

/// ウィンドウごとの, クリップボードの履歴のウィンドウの名前を返します.
///
/// # Arguments
///
/// * `owner` - 貼り付ける先のウィンドウの名前.
///
/// # Returns
///
/// `history-` に `owner` を付けた名前.
pub fn history_label(owner: &str) -> String {
    format!("history-{owner}")
}

/// クリップボードの履歴のウィンドウを開きます. 開いていれば, 前に出します.
///
/// # Arguments
///
/// * `app` - アプリケーションのハンドル.
/// * `window` - 呼び出したウィンドウ (貼り付ける先).
/// * `title` - ウィンドウのタイトル.
///
/// # Returns
///
/// 作成や表示に失敗したら, その理由.
// ウィンドウの作成は Tauri のランタイムが要るので, cargo test では検証できない.
#[cfg(not(tarpaulin_include))]
#[tauri::command]
#[specta::specta]
pub async fn open_history<R: Runtime>(
    app: AppHandle<R>,
    window: WebviewWindow<R>,
    title: String,
) -> Result<(), String> {
    let label = history_label(window.label());
    if let Some(history) = app.get_webview_window(&label) {
        return history.set_focus().map_err(|e| e.to_string());
    }
    let builder = WebviewWindowBuilder::new(&app, label, WebviewUrl::default())
        .title(title)
        .inner_size(420.0, 480.0)
        .always_on_top(true)
        // Linux では, 最初のウィンドウ (`tauri.linux.conf.json`) と同じく, 枠を画面で描く
        .decorations(!cfg!(target_os = "linux"));
    build_window(&app, builder).map_err(|e| e.to_string())
}

#[cfg(test)]
#[path = "../../tests/unit/commands/test_window.rs"]
mod tests;
