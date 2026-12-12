//! 設定を読み込むコマンド.

use tauri::State;

use crate::config::{load_from, ConfigPath, ConfigResult};

/// 設定ファイルを読み込みます. 読めなくても, 既定の設定を返します.
///
/// # Arguments
///
/// * `path` - 設定ファイルの場所.
///
/// # Returns
///
/// 使う設定と, 読めなかったときの理由.
#[tauri::command]
#[specta::specta]
pub fn load_config(path: State<'_, ConfigPath>) -> ConfigResult {
    load_from(path.0.as_deref())
}

#[cfg(test)]
#[path = "../../tests/unit/commands/test_config.rs"]
mod tests;
