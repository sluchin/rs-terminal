//! 管理者として, このアプリケーションの新しいウィンドウを開きます (Windows だけ).
//!
//! 管理者のプログラムは, 管理者でないプロセスの疑似コンソールの中では動かせない.
//! そのため, タブではなく, 管理者の別のプロセスで開く. 最初のタブのシェルは, 引数 [`SHELL`] で渡す.

use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// 最初のタブのシェルを渡す引数. この後に, シェルを置く.
pub const SHELL: &str = "--shell";
/// 管理者のプロセスが使う, WebView のデータのディレクトリ (アプリのデータのディレクトリの下).
const WEBVIEW_DATA: &str = "elevated";

/// 起動の引数で渡された, 最初のタブのシェル.
#[derive(Debug, Default)]
pub struct InitialShell(Mutex<InitialState>);

#[derive(Debug, Default)]
struct InitialState {
    shell: Option<String>,
    /// このシェルで起動した疑似端末の ID.
    used_by: Option<u32>,
}

impl InitialShell {
    /// 起動の引数から読みます. [`SHELL`] の次の引数が, シェル.
    pub fn from_args(args: impl IntoIterator<Item = String>) -> Self {
        let shell = args.into_iter().skip_while(|arg| arg != SHELL).nth(1);
        Self(Mutex::new(InitialState {
            shell,
            used_by: None,
        }))
    }

    /// 管理者として起動したとき (シェルを引数で渡されたとき) に, WebView のデータを置くディレクトリ.
    ///
    /// WebView2 は, 管理者のプロセスとそうでないプロセスで, データのディレクトリを一緒に使えない.
    ///
    /// # Arguments
    ///
    /// * `local` - アプリのデータのディレクトリ.
    ///
    /// # Returns
    ///
    /// 引数でシェルを渡されていなければ [`None`] (既定のディレクトリを使う).
    pub fn webview_data_directory(&self, local: &Path) -> Option<PathBuf> {
        let state = self
            .0
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        state.shell.as_ref().map(|_| local.join(WEBVIEW_DATA))
    }

    /// 疑似端末 `id` で使うシェルを返します. 最初に起動する疑似端末だけが使う.
    ///
    /// 同じ ID で起動し直したとき (画面を作り直したとき) も, 同じシェルを返す.
    pub fn take(&self, id: u32) -> Option<String> {
        let mut state = self
            .0
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        if *state.used_by.get_or_insert(id) == id {
            state.shell.clone()
        } else {
            None
        }
    }
}

/// 管理者として起動した結果.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Elevated {
    /// 起動した.
    Started,
    /// 利用者が, 確認の画面でやめた.
    Cancelled,
}

/// 管理者としてプログラムを起動する関数. 失敗したら, その理由.
pub type RunAsAdmin = fn(&Path, &[&str]) -> Result<Elevated, String>;

/// 引数を, Windows のコマンドラインの 1 行にします (`CommandLineToArgvW` が元の引数に戻せる形).
///
/// 空白, タブ, `"` を含む引数と空の引数は `"` で囲み, `"` の前の `\` は 2 倍にします.
pub fn command_line(args: &[&str]) -> String {
    let quoted = args.iter().map(|arg| {
        if !arg.is_empty() && !arg.contains([' ', '\t', '"']) {
            return (*arg).to_string();
        }
        let mut text = String::from('"');
        // まだ書いていない, 続いている `\` の数
        let mut backslashes = 0;
        for c in arg.chars() {
            if c == '\\' {
                backslashes += 1;
                continue;
            }
            let count = if c == '"' {
                backslashes * 2 + 1
            } else {
                backslashes
            };
            text.extend(std::iter::repeat_n('\\', count));
            text.push(c);
            backslashes = 0;
        }
        // 閉じる `"` の前の `\` も 2 倍にする
        text.extend(std::iter::repeat_n('\\', backslashes * 2));
        text.push('"');
        text
    });
    quoted.collect::<Vec<_>>().join(" ")
}

/// 管理者としてプログラムを起動します. 確認の画面 (UAC) が出ているあいだは, 戻りません.
///
/// # Errors
///
/// 起動できないとき. Windows 以外では, いつも失敗します.
// OS の確認の画面を出すので, cargo test では確かめられない (引数の形は `command_line` を確かめている).
#[cfg(not(tarpaulin_include))]
pub fn run_as_admin(program: &Path, args: &[&str]) -> Result<Elevated, String> {
    #[cfg(windows)]
    {
        windows::run_as_admin(program, &command_line(args))
    }
    #[cfg(not(windows))]
    {
        let _ = (program, args);
        Err("only on Windows".to_string())
    }
}

#[cfg(windows)]
#[cfg(not(tarpaulin_include))]
mod windows {
    use std::os::windows::ffi::OsStrExt as _;
    use std::path::Path;

    use windows_sys::Win32::Foundation::{GetLastError, ERROR_CANCELLED};
    use windows_sys::Win32::UI::Shell::{
        ShellExecuteExW, SEE_MASK_FLAG_NO_UI, SEE_MASK_NOASYNC, SHELLEXECUTEINFOW,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    use super::Elevated;

    /// 終わりに 0 を付けた UTF-16.
    fn wide(text: impl AsRef<std::ffi::OsStr>) -> Vec<u16> {
        text.as_ref().encode_wide().chain([0]).collect()
    }

    pub fn run_as_admin(program: &Path, parameters: &str) -> Result<Elevated, String> {
        let verb = wide("runas");
        let file = wide(program);
        let parameters = wide(parameters);
        // SAFETY: すべての欄が 0 (null) の構造体は, 正しい値.
        let mut info: SHELLEXECUTEINFOW = unsafe { std::mem::zeroed() };
        info.cbSize = size_of::<SHELLEXECUTEINFOW>() as u32;
        info.fMask = SEE_MASK_NOASYNC | SEE_MASK_FLAG_NO_UI;
        info.lpVerb = verb.as_ptr();
        info.lpFile = file.as_ptr();
        info.lpParameters = parameters.as_ptr();
        info.nShow = SW_SHOWNORMAL as _;
        // SAFETY: 文字列は, 呼び出しが終わるまで生きている.
        if unsafe { ShellExecuteExW(&mut info) } != 0 {
            return Ok(Elevated::Started);
        }
        // SAFETY: 直前の呼び出しの失敗の理由を読むだけ.
        let error = unsafe { GetLastError() };
        if error == ERROR_CANCELLED {
            Ok(Elevated::Cancelled)
        } else {
            Err(std::io::Error::from_raw_os_error(error as i32).to_string())
        }
    }
}

#[cfg(test)]
#[path = "../tests/unit/test_elevate.rs"]
mod tests;
