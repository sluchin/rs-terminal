//! クリップボードの履歴を, 読み書きするコマンド.

use tauri::State;

use crate::paste_history::PasteHistory;

/// 履歴を読みます.
///
/// # Arguments
///
/// * `history` - 履歴の状態.
/// * `save` - ファイルに保存するか (設定の `savePasteHistory`).
///
/// # Returns
///
/// 新しい順の文字列.
#[tauri::command]
#[specta::specta]
pub fn load_paste_history(history: State<'_, PasteHistory>, save: bool) -> Vec<String> {
    history.list(save)
}

/// 文字列を履歴に入れます.
///
/// # Arguments
///
/// * `history` - 履歴の状態.
/// * `text` - 入れる文字列.
/// * `save` - ファイルに保存するか (設定の `savePasteHistory`).
///
/// # Returns
///
/// 保存に失敗したら, その理由.
#[tauri::command]
#[specta::specta]
pub fn add_paste_history(
    history: State<'_, PasteHistory>,
    text: String,
    save: bool,
) -> Result<(), String> {
    history.add(&text, save)
}

/// 記録する設定のときだけ, 貼り付けた文字列を履歴に入れます.
///
/// # Arguments
///
/// * `history` - 履歴の状態.
/// * `text` - 入れる文字列.
/// * `save` - ファイルに保存するか (設定の `savePasteHistory`).
///
/// # Returns
///
/// 保存に失敗したら, その理由.
#[tauri::command]
#[specta::specta]
pub fn record_paste_history(
    history: State<'_, PasteHistory>,
    text: String,
    save: bool,
) -> Result<(), String> {
    history.record(&text, save)
}

/// ほかのアプリがクリップボードに入れた文字列を, 履歴に入れます.
///
/// # Arguments
///
/// * `history` - 履歴の状態.
/// * `text` - 入れる文字列.
/// * `save` - ファイルに保存するか (設定の `savePasteHistory`).
///
/// # Returns
///
/// 保存に失敗したら, その理由.
#[tauri::command]
#[specta::specta]
pub fn import_paste_history(
    history: State<'_, PasteHistory>,
    text: String,
    save: bool,
) -> Result<(), String> {
    history.import(&text, save)
}

/// この文字列を, 自動では履歴に入れないようにします.
///
/// # Arguments
///
/// * `history` - 履歴の状態.
/// * `text` - 入れない文字列.
/// * `save` - ファイルに保存するか (設定の `savePasteHistory`).
///
/// # Returns
///
/// 保存に失敗したら, その理由.
#[tauri::command]
#[specta::specta]
pub fn skip_paste_history(
    history: State<'_, PasteHistory>,
    text: String,
    save: bool,
) -> Result<(), String> {
    history.skip(&text, save)
}

/// クリップボードを記録するかどうかを返します.
///
/// # Arguments
///
/// * `history` - 履歴の状態.
///
/// # Returns
///
/// 記録するなら `true`.
#[tauri::command]
#[specta::specta]
pub fn paste_recording(history: State<'_, PasteHistory>) -> bool {
    history.recording()
}

/// クリップボードを記録するかどうかを変えます.
///
/// # Arguments
///
/// * `history` - 履歴の状態.
/// * `recording` - 記録するかどうか.
///
/// # Returns
///
/// 保存に失敗したら, その理由.
#[tauri::command]
#[specta::specta]
pub fn set_paste_recording(
    history: State<'_, PasteHistory>,
    recording: bool,
) -> Result<(), String> {
    history.set_recording(recording)
}

/// 指定した文字列だけを, 履歴から消します.
///
/// # Arguments
///
/// * `history` - 履歴の状態.
/// * `texts` - 消す文字列.
/// * `save` - ファイルに保存するか (設定の `savePasteHistory`).
///
/// # Returns
///
/// 保存に失敗したら, その理由.
#[tauri::command]
#[specta::specta]
pub fn remove_paste_history(
    history: State<'_, PasteHistory>,
    texts: Vec<String>,
    save: bool,
) -> Result<(), String> {
    history.remove(&texts, save)
}

/// 履歴をすべて消します.
///
/// # Arguments
///
/// * `history` - 履歴の状態.
/// * `save` - ファイルに保存するか (設定の `savePasteHistory`).
///
/// # Returns
///
/// ファイルを消せなければ, その理由.
#[tauri::command]
#[specta::specta]
pub fn clear_paste_history(history: State<'_, PasteHistory>, save: bool) -> Result<(), String> {
    history.clear(save)
}

#[cfg(test)]
#[path = "../../tests/unit/commands/test_paste_history.rs"]
mod tests;
