//! 端末の出力の記録 (ログ) を, 始める・止めるコマンド.

use tauri::State;

use crate::config::{load_from, ConfigPath};
use crate::session_log::{open_log_file, Clock, LogState, SessionLog};

/// 行の頭に付ける時刻 (`[2026-12-14 09:30:00] `) を作ります.
fn local_timestamp() -> String {
    chrono::Local::now()
        .format("[%Y-%m-%d %H:%M:%S] ")
        .to_string()
}

/// 疑似端末の出力を, ファイルへ記録し始めます. 同じ疑似端末を記録中なら, 新しいファイルに切り替えます.
///
/// 追記するか, 制御文字を取り除くか, 時刻を付けるかは, 設定 (`logAppend`, `logPlain`, `logTimestamp`) で決めます.
///
/// # Arguments
///
/// * `state` - 記録の状態.
/// * `config_path` - 設定ファイルの場所.
/// * `id` - 疑似端末の ID.
/// * `path` - 記録するファイルの場所. 無ければ作る.
///
/// # Returns
///
/// 成功した場合は [`Ok`]. ファイルを開けなかった場合は, 理由の文字列.
#[tauri::command]
#[specta::specta]
pub fn start_log(
    state: State<'_, LogState>,
    config_path: State<'_, ConfigPath>,
    id: u32,
    path: String,
) -> Result<(), String> {
    let config = load_from(config_path.0.as_deref()).config;
    let file = open_log_file(std::path::Path::new(&path), config.log_append)?;
    let clock: Option<Clock> = config
        .log_timestamp
        .then(|| Box::new(local_timestamp) as Clock);
    state.start(id, SessionLog::new(Box::new(file), config.log_plain, clock));
    log::info!("Started recording the log: id={id} path={path}");
    Ok(())
}

/// 疑似端末の出力の記録を止めます. 記録していなければ, 何もしません.
///
/// # Arguments
///
/// * `state` - 記録の状態.
/// * `id` - 疑似端末の ID.
#[tauri::command]
#[specta::specta]
pub fn stop_log(state: State<'_, LogState>, id: u32) {
    if state.stop(id) {
        log::info!("Stopped recording the log: id={id}");
    }
}

/// 疑似端末の出力を記録中かを返します.
///
/// # Arguments
///
/// * `state` - 記録の状態.
/// * `id` - 疑似端末の ID.
///
/// # Returns
///
/// 記録中なら true.
#[tauri::command]
#[specta::specta]
pub fn is_logging(state: State<'_, LogState>, id: u32) -> bool {
    state.is_active(id)
}

#[cfg(test)]
#[path = "../../tests/unit/commands/test_session_log.rs"]
mod tests;
