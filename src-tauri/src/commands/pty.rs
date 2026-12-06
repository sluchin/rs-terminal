//! 疑似端末の起動・入力・サイズ変更・終了のコマンド.

use tauri::{AppHandle, Emitter, Runtime, State};

use crate::pty::{default_shell, PtySession, PtyState};

/// 疑似端末の出力を, フロントエンドに知らせるイベントの名前. ペイロードは, 出力の文字列.
pub const EVENT_OUTPUT: &str = "pty-output";
/// 疑似端末の中のプロセスが終了したことを, フロントエンドに知らせるイベントの名前.
pub const EVENT_EXIT: &str = "pty-exit";

/// シェルを疑似端末の中で起動します. すでに起動していれば, 終了させて置き換えます.
///
/// 出力は [`EVENT_OUTPUT`], 終了は [`EVENT_EXIT`] のイベントで知らせます.
///
/// # Arguments
///
/// * `app` - アプリケーションのハンドル (イベントの送信に使う).
/// * `state` - 疑似端末の状態.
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
            let _ = output_app.emit(EVENT_OUTPUT, text);
        },
        move || {
            let _ = app.emit(EVENT_EXIT, ());
        },
    )?;
    state.replace(session);
    Ok(())
}

/// 疑似端末に文字列を書き込みます (キー入力の送信).
///
/// # Arguments
///
/// * `state` - 疑似端末の状態.
/// * `data` - 書き込む文字列.
///
/// # Returns
///
/// 成功した場合は [`Ok`]. 疑似端末が無いか, 書き込みに失敗した場合は, 理由の文字列.
#[tauri::command]
#[specta::specta]
pub fn write_pty(state: State<'_, PtyState>, data: String) -> Result<(), String> {
    state.write(&data)
}

/// 疑似端末の大きさを変えます.
///
/// # Arguments
///
/// * `state` - 疑似端末の状態.
/// * `rows` - 行数.
/// * `cols` - 桁数.
///
/// # Returns
///
/// 成功した場合は [`Ok`]. 疑似端末が無いか, 失敗した場合は, 理由の文字列.
#[tauri::command]
#[specta::specta]
pub fn resize_pty(state: State<'_, PtyState>, rows: u16, cols: u16) -> Result<(), String> {
    state.resize(rows, cols)
}

/// 疑似端末を終了します. 起動していなければ, 何もしません.
///
/// # Arguments
///
/// * `state` - 疑似端末の状態.
#[tauri::command]
#[specta::specta]
pub fn stop_pty(state: State<'_, PtyState>) {
    state.stop();
}

#[cfg(test)]
#[path = "../../tests/unit/commands/test_pty.rs"]
mod tests;
