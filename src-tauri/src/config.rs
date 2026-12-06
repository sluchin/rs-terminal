//! 設定ファイルの読み込み.
//!
//! 設定は JSON のファイル (`<設定ディレクトリ>/rsterminal/config.json`) に書く. 書いていない項目は, 既定値になる.
//! ファイルが無いときは, 既定値で動く. 読めないときや, 書式が正しくないときも, 既定値で動き, 理由を知らせる.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

/// 文字の大きさ (px) の下限.
pub const MIN_FONT_SIZE: u16 = 6;
/// 文字の大きさ (px) の上限.
pub const MAX_FONT_SIZE: u16 = 72;

/// 設定. JSON のキーは, キャメルケース (`fontSize` など).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, specta::Type)]
#[serde(default, rename_all = "camelCase")]
pub struct Config {
    /// 端末の文字のフォント (CSS の `font-family` の書き方).
    pub font_family: String,
    /// 端末の文字の大きさ (px). [`MIN_FONT_SIZE`] から [`MAX_FONT_SIZE`] に収める.
    pub font_size: u16,
    /// 端末の背景の色 (CSS の色).
    pub background: String,
    /// 端末の文字の色 (CSS の色).
    pub foreground: String,
    /// 起動するシェル. 無い (または空) ときは, 環境変数 `SHELL` (Windows では `COMSPEC`).
    pub shell: Option<String>,
    /// シェルに渡す引数.
    pub shell_args: Vec<String>,
    /// シェルを起動するディレクトリ. 先頭の `~` はホームディレクトリ. 無いときは, ホームディレクトリ.
    pub cwd: Option<String>,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            font_family: "Menlo, Consolas, 'DejaVu Sans Mono', monospace".to_string(),
            font_size: 14,
            background: "#181a20".to_string(),
            foreground: "#e6e6e6".to_string(),
            shell: None,
            shell_args: Vec::new(),
            cwd: None,
        }
    }
}

impl Config {
    /// 値を, 使える範囲に収めた設定を返します.
    ///
    /// # Returns
    ///
    /// 文字の大きさを [`MIN_FONT_SIZE`] から [`MAX_FONT_SIZE`] に収め, 空のシェルを「無い」にした設定.
    pub fn sanitized(mut self) -> Self {
        self.font_size = self.font_size.clamp(MIN_FONT_SIZE, MAX_FONT_SIZE);
        self.shell = self.shell.filter(|shell| !shell.is_empty());
        self.cwd = self.cwd.filter(|cwd| !cwd.is_empty());
        self
    }
}

/// 設定の読み込みの結果. 読めなくても, 既定の設定を持つ.
#[derive(Debug, Clone, PartialEq, Serialize, specta::Type)]
pub struct ConfigResult {
    /// 使う設定.
    pub config: Config,
    /// 読めなかったときの理由. 読めたら [`None`].
    pub error: Option<String>,
}

/// 設定ファイルの場所. アプリが管理する (テストでは, 一時ファイルを指す).
pub struct ConfigPath(pub Option<PathBuf>);

impl ConfigPath {
    /// 既定の場所 (`<設定ディレクトリ>/rsterminal/config.json`) を返します.
    ///
    /// # Returns
    ///
    /// 設定ディレクトリを取得できなければ, 場所の無い [`ConfigPath`].
    pub fn default_location() -> Self {
        Self(dirs::config_dir().map(|dir| dir.join("rsterminal").join("config.json")))
    }
}

/// 設定ファイルを読み込みます.
///
/// # Arguments
///
/// * `path` - 設定ファイルの場所. [`None`] なら, 既定の設定.
///
/// # Returns
///
/// ファイルが無ければ, 既定の設定. 読めない, または書式が正しくなければ, 既定の設定と理由.
pub fn load_from(path: Option<&Path>) -> ConfigResult {
    let fallback = |error: Option<String>| ConfigResult {
        config: Config::default(),
        error,
    };
    let Some(path) = path else {
        return fallback(None);
    };
    let text = match std::fs::read_to_string(path) {
        Ok(text) => text,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return fallback(None),
        Err(e) => {
            return fallback(Some(format!(
                "設定ファイルを読めない ({}): {e}",
                path.display()
            )))
        }
    };
    match serde_json::from_str::<Config>(&text) {
        Ok(config) => ConfigResult {
            config: config.sanitized(),
            error: None,
        },
        Err(e) => fallback(Some(format!(
            "設定ファイルの書式が正しくない ({}): {e}",
            path.display()
        ))),
    }
}

/// シェルを起動するディレクトリを決めます.
///
/// # Arguments
///
/// * `cwd` - 設定の `cwd`.
/// * `home` - ホームディレクトリ.
///
/// # Returns
///
/// 設定の値. 先頭の `~` は `home` に置き換える. 設定が無ければ `home`.
pub fn resolve_cwd(cwd: Option<&str>, home: Option<PathBuf>) -> Option<PathBuf> {
    match cwd {
        None => home,
        Some("~") => home,
        Some(path) => match (path.strip_prefix("~/"), home) {
            (Some(rest), Some(home)) => Some(home.join(rest)),
            _ => Some(PathBuf::from(path)),
        },
    }
}

#[cfg(test)]
#[path = "../tests/unit/test_config.rs"]
mod tests;
