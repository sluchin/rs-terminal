//! 疑似端末の起動・入力・サイズ変更・終了のコマンド.

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Runtime, State};

use crate::config::{load_from, resolve_cwd, ConfigPath};
use crate::elevate::InitialShell;
use crate::powershell::detect_powershell;
use crate::pty::{default_shell, PtySession, PtyState};
use crate::session_log::LogState;
use crate::shell::{choices, detect_mingw_shells, resolve, MingwShell, ShellChoice};

/// 疑似端末の出力を, フロントエンドに知らせるイベントの名前. ペイロードは [`PtyOutput`].
pub const EVENT_OUTPUT: &str = "pty-output";
/// 疑似端末の中のプロセスが終了したことを, フロントエンドに知らせるイベントの名前. ペイロードは [`PtyExit`].
pub const EVENT_EXIT: &str = "pty-exit";

/// ログの記録が, 書けずに止まったことを知らせるイベントの名前. ペイロードは [`LogFailed`].
pub const EVENT_LOG_FAILED: &str = "log-failed";

/// [`EVENT_LOG_FAILED`] のペイロード.
#[derive(Clone, Serialize)]
pub struct LogFailed {
    /// 記録していた疑似端末の ID.
    pub id: u32,
    /// 書けなかった理由.
    pub message: String,
}

/// [`EVENT_OUTPUT`] のペイロード.
#[derive(Clone, Serialize)]
pub struct PtyOutput {
    /// 出力した疑似端末の ID.
    pub id: u32,
    /// 出力の文字列.
    pub data: String,
}

/// [`EVENT_EXIT`] のペイロード.
#[derive(Clone, Serialize)]
pub struct PtyExit {
    /// 終了した疑似端末の ID.
    pub id: u32,
}

/// 新しいタブで選べるシェルの一覧を返します (右クリックのメニューに出す).
///
/// # Returns
///
/// Windows は, `cmd.exe` と, 見つかった PowerShell と MinGW 系の bash. ほかの OS は, 空.
#[tauri::command]
#[specta::specta]
pub fn list_shells() -> Vec<ShellChoice> {
    shell_list(cfg!(windows), &detect_mingw_shells(), detect_powershell())
}

/// 管理者のウィンドウで開けるシェルの一覧を返します (右クリックのメニューに出す).
///
/// # Returns
///
/// Windows は, `cmd.exe` と, 見つかった PowerShell. MinGW 系は, 普通の利用者の環境を使うので出さない. ほかの OS は, 空.
#[tauri::command]
#[specta::specta]
pub fn list_admin_shells() -> Vec<ShellChoice> {
    admin_shells(cfg!(windows), detect_powershell())
}

/// 新しいタブで選べるシェルを並べます. `cmd.exe`, PowerShell, MinGW 系の順.
///
/// # Arguments
///
/// * `windows` - Windows か.
/// * `mingw` - 見つかった MinGW 系の bash.
/// * `powershell` - 見つかった PowerShell.
pub fn shell_list(
    windows: bool,
    mingw: &[MingwShell],
    powershell: Vec<ShellChoice>,
) -> Vec<ShellChoice> {
    let mut shells = choices(windows, mingw);
    // 先頭は cmd.exe. Windows 以外は空のまま
    if windows {
        shells.splice(1..1, powershell);
    }
    shells
}

/// 管理者のウィンドウで開けるシェルを並べます. `cmd.exe`, PowerShell の順.
///
/// # Arguments
///
/// * `windows` - Windows か.
/// * `powershell` - 見つかった PowerShell.
pub fn admin_shells(windows: bool, powershell: Vec<ShellChoice>) -> Vec<ShellChoice> {
    shell_list(windows, &[], powershell)
}

/// シェルを疑似端末の中で起動します. 同じ ID の疑似端末が起動していれば, 終了させて置き換えます.
///
/// 出力は [`EVENT_OUTPUT`], 終了は [`EVENT_EXIT`], ログを書けなかったことは [`EVENT_LOG_FAILED`] のイベントで知らせます.
///
/// # Arguments
///
/// * `app` - アプリケーションのハンドル (イベントの送信に使う).
/// * `state` - 疑似端末の状態.
/// * `config_path` - 設定ファイルの場所. シェルと引数と作業ディレクトリを, ここから読む.
/// * `id` - 疑似端末の ID (フロントエンドが決める. 出力を受け取る側が先に用意できるように).
/// * `rows` - 行数.
/// * `cols` - 桁数.
/// * `shell` - このタブで使うシェル ([`list_shells`] が返した値). 無ければ, 起動の引数で渡されたシェル
///   (最初の疑似端末だけ. [`InitialShell`]), それも無ければ, 設定のシェル.
///
/// # Returns
///
/// 成功した場合は [`Ok`]. 起動に失敗した場合は, 理由の文字列.
#[tauri::command]
#[specta::specta]
pub fn start_pty<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, PtyState>,
    config_path: State<'_, ConfigPath>,
    id: u32,
    rows: u16,
    cols: u16,
    shell: Option<String>,
) -> Result<(), String> {
    // 起動のたびに読む (設定を直したあとに開く, 新しいタブと画面に反映する). 読めないときの知らせは, 起動のときに出している.
    let config = load_from(config_path.0.as_deref()).config;
    let shell = shell.or_else(|| app.try_state::<InitialShell>()?.take(id));
    // 選んだシェルは, 設定の引数 (設定のシェル向け) を使わない.
    let (name, args) = match &shell {
        Some(choice) => (Some(choice.as_str()), &[][..]),
        None => (config.shell.as_deref(), &config.shell_args[..]),
    };
    let shell = resolve(name, args, &detect_mingw_shells(), &default_shell())?;
    let cwd = resolve_cwd(
        config.cwd.as_deref(),
        std::env::var_os("HOME").map(std::path::PathBuf::from),
    );
    let output_app = app.clone();
    let exit_app = app.clone();
    let session = PtySession::spawn(
        &shell,
        cwd.as_deref(),
        rows,
        cols,
        move |text| {
            if let Some(logs) = output_app.try_state::<LogState>() {
                if let Some(message) = logs.record(id, &text) {
                    let _ = output_app.emit(EVENT_LOG_FAILED, LogFailed { id, message });
                }
            }
            // 画面 (ウィンドウ) が閉じたあとの送信の失敗は, 捨てて構わない
            let _ = output_app.emit(EVENT_OUTPUT, PtyOutput { id, data: text });
        },
        move || {
            if let Some(logs) = exit_app.try_state::<LogState>() {
                logs.stop(id);
            }
            let _ = app.emit(EVENT_EXIT, PtyExit { id });
        },
    )?;
    let program = &shell.program;
    log::info!("Started a pseudo terminal: id={id} program={program} cwd={cwd:?}");
    state.replace(id, session);
    Ok(())
}

/// 疑似端末に文字列を書き込みます (キー入力の送信).
///
/// # Arguments
///
/// * `state` - 疑似端末の状態.
/// * `id` - 疑似端末の ID.
/// * `data` - 書き込む文字列.
///
/// # Returns
///
/// 成功した場合は [`Ok`]. 疑似端末が無いか, 書き込みに失敗した場合は, 理由の文字列.
#[tauri::command]
#[specta::specta]
pub fn write_pty(state: State<'_, PtyState>, id: u32, data: String) -> Result<(), String> {
    Ok(state.write(id, &data)?)
}

/// 疑似端末の大きさを変えます.
///
/// # Arguments
///
/// * `state` - 疑似端末の状態.
/// * `id` - 疑似端末の ID.
/// * `rows` - 行数.
/// * `cols` - 桁数.
///
/// # Returns
///
/// 成功した場合は [`Ok`]. 疑似端末が無いか, 失敗した場合は, 理由の文字列.
#[tauri::command]
#[specta::specta]
pub fn resize_pty(state: State<'_, PtyState>, id: u32, rows: u16, cols: u16) -> Result<(), String> {
    Ok(state.resize(id, rows, cols)?)
}

/// 疑似端末を終了します. 起動していなければ, 何もしません.
///
/// # Arguments
///
/// * `state` - 疑似端末の状態.
/// * `logs` - 記録の状態 (記録中なら, 止める).
/// * `id` - 疑似端末の ID.
#[tauri::command]
#[specta::specta]
pub fn stop_pty(state: State<'_, PtyState>, logs: State<'_, LogState>, id: u32) {
    logs.stop(id);
    state.stop(id);
}

#[cfg(test)]
#[path = "../../tests/unit/commands/test_pty.rs"]
mod tests;
