//! クリップボードの履歴.
//!
//! 保存先は, 設定ディレクトリの `rsterminal/paste_history.json` (文字列の配列. 新しい順) です.
//! パスワードなども残りうるので, 利用者だけが読める権限 (Unix) で書きます.
//! 設定の `savePasteHistory` が false なら, メモリーだけに持ち, ファイルは消します.
//! 全ウィンドウで 1 つの履歴を使います. ファイルは操作のたびに読み直すので, 別に起動したアプリの追加も消しません.

use std::collections::HashSet;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError};

/// 残す件数.
pub const MAX_ENTRIES: usize = 50;
/// 1 件の長さ (文字数) の上限. これより長い文字列は, 残さない.
pub const MAX_LENGTH: usize = 100_000;

/// 履歴の状態. アプリが管理する.
pub struct PasteHistory {
    /// 保存先. 設定ディレクトリを取得できなければ, 無い.
    path: Option<PathBuf>,
    /// 保存しないときの履歴. 保存するときは, 使わない.
    memory: Mutex<Vec<String>>,
    /// ファイルが無いときの, 記録を止めているかどうか.
    paused: AtomicBool,
    /// 消した文字列. クリップボードに残っていても, 自動では入れ直さない.
    removed: Mutex<HashSet<String>>,
    /// 前に取り込もうとしたクリップボードの内容.
    seen: Mutex<String>,
}

impl PasteHistory {
    /// 保存先を指定して作ります.
    ///
    /// # Arguments
    ///
    /// * `path` - 保存先. [`None`] なら, メモリーだけに持つ.
    pub fn new(path: Option<PathBuf>) -> Self {
        Self {
            path,
            memory: Mutex::new(Vec::new()),
            paused: AtomicBool::new(false),
            removed: Mutex::default(),
            seen: Mutex::default(),
        }
    }

    /// 既定の保存先 (`<設定ディレクトリ>/rsterminal/paste_history.json`) で作ります.
    ///
    /// # Returns
    ///
    /// 設定ディレクトリを取得できなければ, 保存先の無い [`PasteHistory`].
    pub fn default_location() -> Self {
        Self::new(dirs::config_dir().map(|dir| dir.join("rsterminal").join("paste_history.json")))
    }

    /// 履歴を返します.
    ///
    /// # Arguments
    ///
    /// * `save` - ファイルに保存するか.
    ///
    /// # Returns
    ///
    /// 新しい順の文字列.
    pub fn list(&self, save: bool) -> Vec<String> {
        let memory = self.lock();
        self.current(&memory, save)
    }

    /// クリップボードを記録するかどうかを返します.
    pub fn recording(&self) -> bool {
        match &self.path {
            Some(path) => !marker(path).exists(),
            None => !self.paused.load(Ordering::Relaxed),
        }
    }

    /// クリップボードを記録するかどうかを変えます. 次の起動でも, 同じです.
    ///
    /// # Errors
    ///
    /// 目印のファイルを, 作れないか消せないとき.
    pub fn set_recording(&self, recording: bool) -> Result<(), String> {
        self.paused.store(!recording, Ordering::Relaxed);
        match &self.path {
            Some(path) if recording => remove(&marker(path)),
            Some(path) => write(&marker(path), &[]),
            None => Ok(()),
        }
    }

    /// 記録する設定のときだけ, 貼り付けた文字列を足します.
    ///
    /// # Errors
    ///
    /// ファイルを書けないとき.
    pub fn record(&self, text: &str, save: bool) -> Result<(), String> {
        if self.recording() {
            self.add(text, save)
        } else {
            Ok(())
        }
    }

    /// ほかのアプリがクリップボードに入れた文字列を足します.
    /// 記録を止めているときと, 消した文字列 ([`Self::skip`] を含む) は, 足しません.
    /// 前に取り込もうとした内容と同じなら, 何もしません (ウィンドウに戻るたびに, 順番が変わらないように).
    ///
    /// # Errors
    ///
    /// ファイルを書けないとき.
    pub fn import(&self, text: &str, save: bool) -> Result<(), String> {
        let mut seen = self.seen.lock().unwrap_or_else(PoisonError::into_inner);
        let unchanged = *seen == text;
        text.clone_into(&mut seen);
        if unchanged || self.removed().contains(text) {
            Ok(())
        } else {
            self.record(text, save)
        }
    }

    /// この文字列を, [`Self::import`] で足さないようにします.
    pub fn skip(&self, text: &str) {
        self.removed().insert(text.to_string());
    }

    /// 文字列を, 履歴の先頭に入れます. 同じ文字列があれば, 先頭へ移します.
    /// 空白だけの文字列と, [`MAX_LENGTH`] より長い文字列は, 入れません.
    ///
    /// # Arguments
    ///
    /// * `text` - コピーしたか, 貼り付けたか, 追加した文字列.
    /// * `save` - ファイルに保存するか.
    ///
    /// # Returns
    ///
    /// 保存に失敗したら, その理由.
    pub fn add(&self, text: &str, save: bool) -> Result<(), String> {
        if text.trim().is_empty() || text.chars().count() > MAX_LENGTH {
            return Ok(());
        }
        self.removed().remove(text);
        let mut memory = self.lock();
        let mut entries = self.current(&memory, save);
        entries.retain(|entry| entry != text);
        entries.insert(0, text.to_string());
        entries.truncate(MAX_ENTRIES);
        self.store(&mut memory, entries, save)
    }

    /// 指定した文字列だけを, 履歴から消します.
    ///
    /// # Arguments
    ///
    /// * `texts` - 消す文字列.
    /// * `save` - ファイルに保存するか.
    ///
    /// # Returns
    ///
    /// 保存に失敗したら, その理由.
    pub fn remove(&self, texts: &[String], save: bool) -> Result<(), String> {
        self.removed().extend(texts.iter().cloned());
        let mut memory = self.lock();
        let mut entries = self.current(&memory, save);
        entries.retain(|entry| !texts.contains(entry));
        self.store(&mut memory, entries, save)
    }

    /// 履歴を消します. ファイルも消します.
    ///
    /// # Returns
    ///
    /// ファイルを消せなければ, その理由.
    pub fn clear(&self) -> Result<(), String> {
        let mut memory = self.lock();
        // メモリーとファイルの, どちらの文字列も, 自動では入れ直さない
        self.removed().extend(self.current(&memory, true));
        self.removed().extend(memory.drain(..));
        self.path.as_deref().map_or(Ok(()), remove)
    }

    /// 履歴を置き換えます. 保存しないときは, メモリーに持ち, ファイルを消します.
    fn store(
        &self,
        memory: &mut Vec<String>,
        entries: Vec<String>,
        save: bool,
    ) -> Result<(), String> {
        match &self.path {
            Some(path) if save => write(path, &entries),
            path => {
                *memory = entries;
                path.as_deref().map_or(Ok(()), remove)
            }
        }
    }

    fn removed(&self) -> MutexGuard<'_, HashSet<String>> {
        self.removed.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn lock(&self) -> MutexGuard<'_, Vec<String>> {
        // 文字列の配列は, 途中で失敗しても壊れないので, そのまま使う.
        self.memory.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn current(&self, memory: &[String], save: bool) -> Vec<String> {
        match &self.path {
            Some(path) if save => read(path),
            _ => memory.to_vec(),
        }
    }
}

/// 記録を止めている目印のファイル.
fn marker(path: &Path) -> PathBuf {
    path.with_extension("off")
}

/// ファイルから読みます. 無い, 読めない, 書式が正しくないときは, 空にします.
fn read(path: &Path) -> Vec<String> {
    let text = match std::fs::read_to_string(path) {
        Ok(text) => text,
        Err(e) => {
            if e.kind() != std::io::ErrorKind::NotFound {
                log::warn!("Failed to read the paste history: {e}");
            }
            return Vec::new();
        }
    };
    serde_json::from_str(&text)
        .inspect_err(|e| log::warn!("The paste history is malformed: {e}"))
        .unwrap_or_default()
}

/// ファイルへ書きます. 書きかけが残らないよう, 別のファイルに書いてから, 置き換えます.
fn write(path: &Path, entries: &[String]) -> Result<(), String> {
    let run = || -> std::io::Result<()> {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let temporary = path.with_extension("json.tmp");
        let mut options = std::fs::OpenOptions::new();
        options.write(true).create(true).truncate(true);
        #[cfg(unix)]
        std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
        let json = serde_json::to_string_pretty(entries)?;
        options.open(&temporary)?.write_all(json.as_bytes())?;
        std::fs::rename(&temporary, path)
    };
    run().map_err(|e| {
        format!(
            "Could not save the clipboard history ({}): {e}",
            path.display()
        )
    })
}

/// ファイルを消します. 無ければ, 何もしません.
fn remove(path: &Path) -> Result<(), String> {
    match std::fs::remove_file(path) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(format!(
            "Could not remove the clipboard history ({}): {e}",
            path.display()
        )),
        _ => Ok(()),
    }
}

#[cfg(test)]
#[path = "../tests/unit/test_paste_history.rs"]
mod tests;
