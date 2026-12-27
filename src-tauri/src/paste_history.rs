//! クリップボードの履歴.
//!
//! 保存先は, 設定ディレクトリの `rsterminal/paste_history.json` (文字列の配列. 新しい順) です.
//! パスワードなども残りうるので, 利用者だけが読める権限 (Unix) で書きます.
//! 設定の `savePasteHistory` が false なら, メモリーだけに持ち, ファイルは消します.
//! 全ウィンドウで 1 つの履歴を使います. ファイルは操作のたびに読み直すので, 別に起動したアプリの追加も消しません.
//!
//! 自動では入れ直さない文字列 (`.excluded`) と, 前に見たクリップボードの内容 (`.seen`) は, 文字列そのものではなく
//! ハッシュを保存します. 次の起動でも, 消した内容が戻らず, 順番も変わりません.
//! ハッシュには端末ごとの乱数の鍵を使い, 鍵は設定ディレクトリとは別の場所に置きます (設定ディレクトリだけが
//! 持ち出されても, 消した内容を総当たりで調べられないように).

use std::collections::HashSet;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError};

use siphasher::sip::SipHasher24;

/// 残す件数.
pub const MAX_ENTRIES: usize = 50;
/// 1 件の長さ (文字数) の上限. これより長い文字列は, 残さない.
pub const MAX_LENGTH: usize = 100_000;
/// 自動では入れ直さない文字列を, 覚える件数.
const MAX_EXCLUDED: usize = 200;

/// ハッシュの鍵.
type Key = [u8; 16];

/// 履歴の状態. アプリが管理する.
pub struct PasteHistory {
    /// 保存先. 設定ディレクトリを取得できなければ, 無い.
    path: Option<PathBuf>,
    /// 保存しないときの履歴. 保存するときは, 使わない.
    memory: Mutex<Vec<String>>,
    /// ファイルが無いときの, 記録を止めているかどうか.
    paused: AtomicBool,
    /// 保存しないときの, 自動では入れ直さない文字列のハッシュ (新しい順).
    excluded: Mutex<Vec<u64>>,
    /// 保存しないときの, 前に見たクリップボードの内容のハッシュ.
    seen: Mutex<Option<u64>>,
    /// ハッシュの鍵の保存先.
    key_file: Option<PathBuf>,
    /// 保存しないときの, ハッシュの鍵.
    memory_key: Key,
    /// 設定で保存が止められているか.
    disabled: AtomicBool,
}

impl PasteHistory {
    /// 保存先を指定して作ります.
    ///
    /// # Arguments
    ///
    /// * `path` - 保存先. [`None`] なら, メモリーだけに持つ.
    pub fn new(path: Option<PathBuf>) -> Self {
        Self {
            key_file: path.as_deref().map(|path| path.with_extension("key")),
            memory_key: random_key(),
            disabled: AtomicBool::new(false),
            path,
            memory: Mutex::new(Vec::new()),
            paused: AtomicBool::new(false),
            excluded: Mutex::default(),
            seen: Mutex::default(),
        }
    }

    /// 既定の保存先 (`<設定ディレクトリ>/rsterminal/paste_history.json`) で作ります.
    ///
    /// # Returns
    ///
    /// 設定ディレクトリを取得できなければ, 保存先の無い [`PasteHistory`].
    /// ハッシュの鍵は, データのディレクトリ (取得できなければ, 保存先の隣) に置く.
    pub fn default_location() -> Self {
        let file = |dir: PathBuf, name: &str| dir.join("rsterminal").join(name);
        let mut history = Self::new(dirs::config_dir().map(|dir| file(dir, "paste_history.json")));
        if let Some(dir) = dirs::data_local_dir() {
            history.key_file = Some(file(dir, "paste_history.key"));
        }
        history
    }

    /// 設定の `savePasteHistory` を反映します. 保存しないときは, 残っているファイルを消し, 以後は書きません
    /// (古い設定のままのウィンドウが, `save` に true を渡しても).
    ///
    /// # Errors
    ///
    /// ファイルを消せないとき.
    pub fn set_saving(&self, saving: bool) -> Result<(), String> {
        self.disabled.store(!saving, Ordering::Relaxed);
        if saving {
            Ok(())
        } else {
            self.discard_files()
        }
    }

    /// 呼び出し元の指定と設定の両方が許すときだけ, 保存します.
    fn saving(&self, save: bool) -> bool {
        save && !self.disabled.load(Ordering::Relaxed)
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
        let save = self.saving(save);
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
            Some(path) => write(&marker(path), b""),
            None => Ok(()),
        }
    }

    /// 記録する設定のときだけ, コピーしたか貼り付けた文字列を足します.
    /// どちらもクリップボードの内容なので, 見たものとして覚えます (ウィンドウに戻っても, 取り込み直さないように).
    ///
    /// # Errors
    ///
    /// ファイルを書けないとき.
    pub fn record(&self, text: &str, save: bool) -> Result<(), String> {
        let save = self.saving(save);
        if self.recording() {
            self.see(text, save);
            self.add(text, save)
        } else {
            Ok(())
        }
    }

    /// ほかのアプリがクリップボードに入れた文字列を足します.
    /// 記録を止めているときと, 消した文字列 ([`Self::skip`] を含む) は, 足しません.
    /// 前に見た内容と同じなら, 何もしません (ウィンドウに戻るたびに, 順番が変わらないように).
    ///
    /// # Errors
    ///
    /// ファイルを書けないとき.
    pub fn import(&self, text: &str, save: bool) -> Result<(), String> {
        let save = self.saving(save);
        // 記録を止めている間は, ハッシュも残さない
        if !self.recording()
            || !self.see(text, save)
            || self.exclusions(save).contains(&hash(self.key(save), text))
        {
            Ok(())
        } else {
            self.add(text, save)
        }
    }

    /// この文字列を, [`Self::import`] で足さないようにします.
    ///
    /// # Errors
    ///
    /// ファイルを書けないとき.
    pub fn skip(&self, text: &str, save: bool) -> Result<(), String> {
        self.exclude(&[text.to_string()], self.saving(save))
    }

    /// 保存しない設定になったら, 残っているファイルを消します. 記録を止めている目印は, 残します.
    ///
    /// # Errors
    ///
    /// ファイルを消せないとき.
    fn discard_files(&self) -> Result<(), String> {
        let Some(path) = &self.path else {
            return Ok(());
        };
        remove(path)?;
        remove(&backup(path))?;
        remove(&exclusion_file(path))?;
        remove(&seen_file(path))?;
        self.key_file.as_deref().map_or(Ok(()), remove)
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
        let save = self.saving(save);
        self.include(text, save)?;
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
        let save = self.saving(save);
        // 除外の一覧を保存できなくても, 消すのは必ず行う
        let excluded = self.exclude(texts, save);
        let mut memory = self.lock();
        let mut entries = self.current(&memory, save);
        entries.retain(|entry| !texts.contains(entry));
        self.store(&mut memory, entries, save).and(excluded)
    }

    /// 履歴を消します. ファイルも消します.
    ///
    /// # Returns
    ///
    /// ファイルを消せなければ, その理由.
    pub fn clear(&self, save: bool) -> Result<(), String> {
        let save = self.saving(save);
        let mut memory = self.lock();
        // メモリーとファイルの, どちらの文字列も, 自動では入れ直さない
        let mut entries = self.current(&memory, true);
        entries.append(&mut memory);
        // 除外の一覧を保存できなくても, 消すのは必ず行う
        let excluded = self.exclude(&entries, save);
        if let Some(path) = &self.path {
            remove(&backup(path))?;
            remove(path)?;
        }
        excluded
    }

    /// 履歴を置き換えます. 保存しないときは, メモリーに持ち, ファイルを消します.
    fn store(
        &self,
        memory: &mut Vec<String>,
        entries: Vec<String>,
        save: bool,
    ) -> Result<(), String> {
        match &self.path {
            Some(path) if save => {
                keep_malformed(path)?;
                write_json(path, &entries)
            }
            path => {
                *memory = entries;
                path.as_deref().map_or(Ok(()), remove)
            }
        }
    }

    /// 文字列を, 自動では入れ直さないようにします.
    fn exclude(&self, texts: &[String], save: bool) -> Result<(), String> {
        let key = self.key(save);
        let mut hashes: Vec<u64> = texts.iter().map(|text| hash(key, text)).collect();
        let mut listed: HashSet<u64> = hashes.iter().copied().collect();
        hashes.extend(
            self.exclusions(save)
                .into_iter()
                .filter(|h| listed.insert(*h)),
        );
        hashes.truncate(MAX_EXCLUDED);
        self.store_exclusions(hashes, save)
    }

    /// 文字列を, また取り込めるようにします (利用者がコピーや追加をしたとき).
    fn include(&self, text: &str, save: bool) -> Result<(), String> {
        let removed = hash(self.key(save), text);
        let mut hashes = self.exclusions(save);
        let count = hashes.len();
        hashes.retain(|h| *h != removed);
        if hashes.len() == count {
            Ok(())
        } else {
            self.store_exclusions(hashes, save)
        }
    }

    fn exclusions(&self, save: bool) -> Vec<u64> {
        match &self.path {
            Some(path) if save => std::fs::read_to_string(exclusion_file(path))
                .ok()
                .and_then(|text| serde_json::from_str(&text).ok())
                .unwrap_or_default(),
            _ => self.excluded().clone(),
        }
    }

    fn store_exclusions(&self, hashes: Vec<u64>, save: bool) -> Result<(), String> {
        match &self.path {
            Some(path) if save => write_json(&exclusion_file(path), &hashes),
            _ => {
                *self.excluded() = hashes;
                Ok(())
            }
        }
    }

    /// クリップボードの内容を覚えて, 前に覚えた内容から変わったかを返します.
    fn see(&self, text: &str, save: bool) -> bool {
        let new = hash(self.key(save), text);
        let file = self.path.as_deref().filter(|_| save).map(seen_file);
        let mut seen = self.seen.lock().unwrap_or_else(PoisonError::into_inner);
        let old = match &file {
            Some(file) => std::fs::read_to_string(file)
                .ok()
                .and_then(|text| text.parse().ok()),
            None => *seen,
        };
        *seen = Some(new);
        let changed = old != Some(new);
        if let Some(file) = file.filter(|_| changed) {
            // 書けないときは, 次も取り込むだけ
            if let Err(e) = write(&file, new.to_string().as_bytes()) {
                log::warn!("{e}");
            }
        }
        changed
    }

    /// ハッシュの鍵. 保存するときは, ファイルから読み, 無ければ作る.
    fn key(&self, save: bool) -> Key {
        match (&self.path, &self.key_file) {
            (Some(path), Some(file)) if save => load_key(path, file).unwrap_or_else(|e| {
                log::warn!("{e}");
                self.memory_key
            }),
            _ => self.memory_key,
        }
    }

    fn excluded(&self) -> MutexGuard<'_, Vec<u64>> {
        self.excluded.lock().unwrap_or_else(PoisonError::into_inner)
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

/// 鍵を使った, 文字列のハッシュ (SipHash). 版が違う実行ファイルでも, 同じ値になる.
fn hash(key: Key, text: &str) -> u64 {
    SipHasher24::new_with_key(&key).hash(text.as_bytes())
}

/// 乱数の鍵を作ります.
fn random_key() -> Key {
    let mut key = Key::default();
    // OS の乱数を使えないときは, 0 の鍵になる
    let _ = getrandom::fill(&mut key);
    key
}

/// 鍵を読みます. 無ければ作り, 前の鍵で作ったハッシュのファイルを消します.
fn load_key(path: &Path, file: &Path) -> Result<Key, String> {
    if let Some(key) = std::fs::read(file)
        .ok()
        .and_then(|bytes| Key::try_from(bytes).ok())
    {
        return Ok(key);
    }
    let key = random_key();
    write(file, &key)?;
    remove(&exclusion_file(path))?;
    remove(&seen_file(path))?;
    Ok(key)
}

/// 自動では入れ直さない文字列のハッシュのファイル.
fn exclusion_file(path: &Path) -> PathBuf {
    path.with_extension("excluded")
}

/// 前に見たクリップボードの内容のハッシュのファイル.
fn seen_file(path: &Path) -> PathBuf {
    path.with_extension("seen")
}

/// 書式が壊れた履歴を残すファイル.
fn backup(path: &Path) -> PathBuf {
    path.with_extension("json.bak")
}

/// 書式が壊れた履歴は, 上書きする前に, 名前を変えて残す.
fn keep_malformed(path: &Path) -> Result<(), String> {
    // UTF-8 でない形に壊れていても残すので, バイト列で読む
    let malformed = std::fs::read(path)
        .is_ok_and(|bytes| serde_json::from_slice::<Vec<String>>(&bytes).is_err());
    if malformed {
        std::fs::rename(path, backup(path)).map_err(|e| save_error(path, &e))?;
    }
    Ok(())
}

/// 値を JSON にして, ファイルへ書きます.
fn write_json<T: serde::Serialize>(path: &Path, value: &T) -> Result<(), String> {
    let json = serde_json::to_string_pretty(value).map_err(|e| save_error(path, &e.into()))?;
    write(path, json.as_bytes())
}

/// 保存に失敗した理由の文.
fn save_error(path: &Path, e: &std::io::Error) -> String {
    format!(
        "Could not save the clipboard history ({}): {e}",
        path.display()
    )
}

/// ファイルへ書きます. 利用者だけが読める権限 (Unix) にします.
/// 書きかけが残らないよう, 別のファイルに書いてから, 置き換えます.
fn write(path: &Path, contents: &[u8]) -> Result<(), String> {
    let run = || -> std::io::Result<()> {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let mut temporary = path.as_os_str().to_owned();
        temporary.push(".tmp");
        let mut options = std::fs::OpenOptions::new();
        options.write(true).create(true).truncate(true);
        #[cfg(unix)]
        std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
        options.open(&temporary)?.write_all(contents)?;
        std::fs::rename(&temporary, path)
    };
    run().map_err(|e| save_error(path, &e))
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
