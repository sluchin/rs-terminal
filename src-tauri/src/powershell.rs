//! Windows の PowerShell を探します.
//!
//! 見つかったものは, 新しいタブで選べるシェルとして, 右クリックのメニューに出す ([`crate::commands::pty::list_shells`]).

use std::path::{Path, PathBuf};

use crate::shell::ShellChoice;

/// PowerShell を探します.
///
/// Windows PowerShell は `SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe`,
/// PowerShell 7 は `ProgramFiles\PowerShell\7\pwsh.exe` を見て, 無ければ `PATH` から探します
/// (Microsoft Store, winget, Scoop で入れたもの).
///
/// # Arguments
///
/// * `var` - 環境変数を読む関数.
/// * `is_file` - ファイルがあるかを調べる関数.
///
/// # Returns
///
/// 見つかった PowerShell (Windows PowerShell, PowerShell 7 の順). 値は, 実行ファイルのパス.
pub fn detect(
    var: impl Fn(&str) -> Option<String>,
    is_file: impl Fn(&Path) -> bool,
) -> Vec<ShellChoice> {
    let mut found = Vec::new();
    let windows = var("SystemRoot").map(|root| {
        PathBuf::from(root)
            .join("System32")
            .join("WindowsPowerShell")
            .join("v1.0")
            .join("powershell.exe")
    });
    if let Some(program) = windows.filter(|program| is_file(program)) {
        found.push(choice(&program, "Windows PowerShell"));
    }
    let installed = var("ProgramFiles").map(|dir| {
        PathBuf::from(dir)
            .join("PowerShell")
            .join("7")
            .join("pwsh.exe")
    });
    let on_path = var("PATH").into_iter().flat_map(|path| {
        std::env::split_paths(&path)
            .map(|dir| dir.join("pwsh.exe"))
            .collect::<Vec<_>>()
    });
    if let Some(program) = installed.into_iter().chain(on_path).find(|p| is_file(p)) {
        found.push(choice(&program, "PowerShell 7"));
    }
    found
}

fn choice(program: &Path, label: &str) -> ShellChoice {
    ShellChoice {
        value: program.to_string_lossy().into_owned(),
        label: label.to_string(),
    }
}

/// 実際の環境で, PowerShell を探します (Windows だけ. それ以外は, 空).
// 実際のファイルと環境変数を読むので, カバレッジの計測からは外している (`detect` をテストしている).
#[cfg(not(tarpaulin_include))]
pub fn detect_powershell() -> Vec<ShellChoice> {
    if !cfg!(windows) {
        return Vec::new();
    }
    detect(|name| std::env::var(name).ok(), Path::is_file)
}

#[cfg(test)]
#[path = "../tests/unit/test_powershell.rs"]
mod tests;
