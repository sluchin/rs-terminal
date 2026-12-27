//! 設定を読み込むコマンド.

use tauri::State;

use crate::config::{load_from, ConfigPath, ConfigResult};
use crate::paste_history::PasteHistory;

/// 設定ファイルを読み込みます. 読めなくても, 既定の設定を返します.
/// 履歴を保存しない設定なら, 残っている履歴のファイルを消します.
///
/// # Arguments
///
/// * `path` - 設定ファイルの場所.
/// * `history` - 履歴の状態.
///
/// # Returns
///
/// 使う設定と, 読めなかったときの理由.
#[tauri::command]
#[specta::specta]
pub fn load_config(path: State<'_, ConfigPath>, history: State<'_, PasteHistory>) -> ConfigResult {
    let result = load_from(path.0.as_deref());
    // 読めなかったときの既定値は, 保存する. 利用者が止めた保存を, 勝手に消さない.
    if !result.config.save_paste_history {
        if let Err(e) = history.discard_files() {
            log::warn!("{e}");
        }
    }
    result
}

#[cfg(test)]
#[path = "../../tests/unit/commands/test_config.rs"]
mod tests;
