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
/// スクロールバックの行数の上限. 大きすぎると, 端末ごとに, 多くのメモリを使う.
pub const MAX_SCROLLBACK: u32 = 100_000;

/// キーの割り当て. 値は, 修飾キーとキーを `+` でつないだ文字列 (例: `Mod+Shift+T`). 空の文字列なら, 割り当てない.
///
/// 書き方は, フロントエンド (`src/keymap.ts`) が解釈する. `Mod` は, Ctrl か Cmd のどちらか.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, specta::Type)]
#[serde(default, rename_all = "camelCase")]
pub struct Keybindings {
    /// 新しいタブを開く.
    pub new_tab: String,
    /// いまの画面を閉じる (タブの最後の画面なら, タブを閉じる).
    pub close_pane: String,
    /// いまの画面を左右に分ける.
    pub split_row: String,
    /// いまの画面を上下に分ける.
    pub split_column: String,
    /// 次のタブへ移る.
    pub next_tab: String,
    /// 前のタブへ移る.
    pub prev_tab: String,
    /// タブを右へ動かす.
    pub move_tab_next: String,
    /// タブを左へ動かす.
    pub move_tab_prev: String,
    /// いまの画面で, 文字列を検索する.
    pub find: String,
    /// いまの画面の, 選んだ文字列をコピーする.
    pub copy: String,
    /// クリップボードの文字列を, いまの画面へ貼り付ける.
    pub paste: String,
    /// クリップボードの履歴を開く.
    pub paste_history: String,
    /// 全ての文字を選ぶ.
    pub select_all: String,
}

impl Default for Keybindings {
    fn default() -> Self {
        Self {
            new_tab: "Mod+Shift+T".to_string(),
            close_pane: "Mod+Shift+W".to_string(),
            split_row: "Mod+Shift+E".to_string(),
            split_column: "Mod+Shift+O".to_string(),
            next_tab: "Mod+PageDown".to_string(),
            prev_tab: "Mod+PageUp".to_string(),
            move_tab_next: "Mod+Shift+PageDown".to_string(),
            move_tab_prev: "Mod+Shift+PageUp".to_string(),
            find: "Mod+Shift+F".to_string(),
            copy: "Mod+Shift+C".to_string(),
            paste: "Mod+Shift+V".to_string(),
            paste_history: "Mod+Shift+H".to_string(),
            select_all: "Mod+Shift+A".to_string(),
        }
    }
}

/// 設定. JSON のキーは, キャメルケース (`fontSize` など).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, specta::Type)]
#[serde(default, rename_all = "camelCase")]
pub struct Config {
    /// 端末の文字のフォント (CSS の `font-family` の書き方).
    pub font_family: String,
    /// 端末の文字の大きさ (px). [`MIN_FONT_SIZE`] から [`MAX_FONT_SIZE`] に収める.
    pub font_size: u16,
    /// スクロールバック (画面から流れた行を, さかのぼって見られる行数). 0 から [`MAX_SCROLLBACK`] に収める.
    pub scrollback: u32,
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
    /// ログの記録で, 既にあるファイルの末尾に足すか (false なら, 中身を消して書く).
    pub log_append: bool,
    /// ログの記録で, 制御文字 (色や, カーソルの移動など) を取り除いた文字だけを書くか.
    pub log_plain: bool,
    /// ログの記録で, 行の頭に時刻を付けるか.
    pub log_timestamp: bool,
    /// キーの割り当て.
    pub keybindings: Keybindings,
    /// マウスで選んだ文字列を, ボタンを放したときにコピーするか.
    pub copy_on_select: bool,
    /// 端末の右クリックで貼り付けるか. false なら, 右ボタンはアプリ (マウスを使うもの) に渡す.
    pub right_click_paste: bool,
    /// クリップボードの履歴を, ファイルに保存するか.
    pub save_paste_history: bool,
    /// クリップボードの履歴のダイアログに, いつも出す定型の文字列.
    pub paste_history_defaults: Vec<String>,
    /// IME の確定で文字が 2 回送られる不具合を避ける対応を使うか. ライブラリの更新で直ったかを確かめるときに, false にする.
    pub ime_workaround: bool,
    /// 起動のときに, 新しいリリースがあるかを GitHub に問い合わせて, 知らせるか.
    pub check_for_updates: bool,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            font_family: "Menlo, Consolas, 'DejaVu Sans Mono', monospace".to_string(),
            font_size: 14,
            scrollback: 10_000,
            background: "#181a20".to_string(),
            foreground: "#e6e6e6".to_string(),
            shell: None,
            shell_args: Vec::new(),
            cwd: None,
            log_append: true,
            log_plain: true,
            log_timestamp: false,
            keybindings: Keybindings::default(),
            copy_on_select: true,
            right_click_paste: true,
            save_paste_history: true,
            paste_history_defaults: Vec::new(),
            ime_workaround: true,
            check_for_updates: true,
        }
    }
}

impl Config {
    /// 値を, 使える範囲に収めた設定を返します.
    ///
    /// # Returns
    ///
    /// 文字の大きさを [`MIN_FONT_SIZE`] から [`MAX_FONT_SIZE`] に, スクロールバックを [`MAX_SCROLLBACK`] 以下に収め, 空のシェルを「無い」にした設定.
    pub fn sanitized(mut self) -> Self {
        self.font_size = self.font_size.clamp(MIN_FONT_SIZE, MAX_FONT_SIZE);
        self.scrollback = self.scrollback.min(MAX_SCROLLBACK);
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
                "Could not read the config file ({}): {e}",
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
            "The config file is malformed ({}): {e}",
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
