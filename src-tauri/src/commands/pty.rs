//! 疑似端末の起動・入力・サイズ変更・終了のコマンド.

use serde::Serialize;
use tauri::{AppHandle, Emitter, Runtime, State};

use crate::pty::{default_shell, PtySession, PtyState};

/// 疑似端末の出力を, フロントエンドに知らせるイベントの名前. ペイロードは [`PtyOutput`].
pub const EVENT_OUTPUT: &str = "pty-output";
/// 疑似端末の中のプロセスが終了したことを, フロントエンドに知らせるイベントの名前. ペイロードは [`PtyExit`].
pub const EVENT_EXIT: &str = "pty-exit";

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

/// シェルを疑似端末の中で起動します. 同じ ID の疑似端末が起動していれば, 終了させて置き換えます.
///
/// 出力は [`EVENT_OUTPUT`], 終了は [`EVENT_EXIT`] のイベントで知らせます.
///
/// # Arguments
///
/// * `app` - アプリケーションのハンドル (イベントの送信に使う).
/// * `state` - 疑似端末の状態.
/// * `id` - 疑似端末の ID (フロントエンドが決める. 出力を受け取る側が先に用意できるように).
/// * `rows` - 行数.
/// * `cols` - 桁数.
///
/// # Returns
///
/// 成功した場合は [`Ok`]. 起動に失敗した場合は, 理由の文字列.
#[tauri::command]
#[specta::specta]
pub fn start_pty<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, PtyState>,
    id: u32,
    rows: u16,
    cols: u16,
) -> Result<(), String> {
    let output_app = app.clone();
    let session = PtySession::spawn(
        &default_shell(),
        &[],
        rows,
        cols,
        move |text| {
            // 画面 (ウィンドウ) が閉じたあとの送信の失敗は、捨てて構わない
            let _ = output_app.emit(EVENT_OUTPUT, PtyOutput { id, data: text });
        },
        move || {
            let _ = app.emit(EVENT_EXIT, PtyExit { id });
        },
    )?;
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
    state.write(id, &data)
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
    state.resize(id, rows, cols)
}

/// 疑似端末を終了します. 起動していなければ, 何もしません.
///
/// # Arguments
///
/// * `state` - 疑似端末の状態.
/// * `id` - 疑似端末の ID.
#[tauri::command]
#[specta::specta]
pub fn stop_pty(state: State<'_, PtyState>, id: u32) {
    state.stop(id);
}

#[cfg(test)]
#[path = "../../tests/unit/commands/test_pty.rs"]
mod tests;
