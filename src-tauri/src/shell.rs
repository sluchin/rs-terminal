//! 起動するシェルを決めるモジュール (Windows の MinGW / MSYS2 / Git Bash の bash を含む).
//!
//! Tauri のランタイムに依存しない. ファイルと環境変数の調べ方は, 呼び出し側が関数で渡す (テストできるように).
//!
//! 設定の `shell` に, 次の名前を書くと, 見つかった bash を使います (Windows だけ).
//!
//! | 名前 | シェル |
//! | :--- | :--- |
//! | `msys2` | MSYS2 の bash (`MSYSTEM=MSYS`) |
//! | `mingw64` | MSYS2 の MinGW64 環境の bash (`MSYSTEM=MINGW64`) |
//! | `ucrt64` | MSYS2 の UCRT64 環境の bash (`MSYSTEM=UCRT64`) |
//! | `git-bash` | Git for Windows の bash |
//! | `mingw-msys` | 古い MinGW の MSYS 1.0 の bash |
//! | `mingw` | `mingw64`, `mingw-msys`, `git-bash` のうち, 最初に見つかったもの |

use std::path::{Path, PathBuf};

use serde::Serialize;

/// `shell` に書ける, MinGW 系のシェルの名前 (`mingw` は, 見つかったものから選ぶ別名).
pub const MINGW_NAMES: [&str; 6] = [
    "mingw",
    "msys2",
    "mingw64",
    "ucrt64",
    "git-bash",
    "mingw-msys",
];

/// 見つかった, MinGW 系の bash.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MingwShell {
    /// 設定の `shell` に書く名前 (`msys2` など).
    pub name: &'static str,
    /// `bash.exe` のパス.
    pub bash: PathBuf,
    /// 環境変数 `MSYSTEM` に入れる値. 入れないもの (Git Bash など, ログインのスクリプトが決める) は [`None`].
    pub msystem: Option<&'static str>,
}

/// 起動するシェルと, その引数, 追加する環境変数.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Shell {
    /// 起動するプログラム.
    pub program: String,
    /// プログラムの引数.
    pub args: Vec<String>,
    /// 追加する環境変数 (名前, 値).
    pub env: Vec<(String, String)>,
}

/// MinGW 系の bash を探します.
///
/// MSYS2 は, 環境変数 `MSYS2_ROOT` か `C:\msys64` (`C:\msys32`), Git Bash は `Git\bin\bash.exe`
/// (`ProgramFiles`, `ProgramFiles(x86)`, `LOCALAPPDATA\Programs` の下), 古い MinGW は `C:\MinGW\msys\1.0` を見ます.
///
/// # Arguments
///
/// * `var` - 環境変数を読む関数.
/// * `is_file` - ファイルがあるかを調べる関数.
///
/// # Returns
///
/// 見つかった bash (`msys2`, `mingw64`, `ucrt64`, `git-bash`, `mingw-msys` の順).
pub fn detect_mingw(
    var: impl Fn(&str) -> Option<String>,
    is_file: impl Fn(&Path) -> bool,
) -> Vec<MingwShell> {
    let mut found = Vec::new();
    let mut roots: Vec<PathBuf> = var("MSYS2_ROOT").into_iter().map(PathBuf::from).collect();
    roots.extend(["C:\\msys64", "C:\\msys32"].map(PathBuf::from));
    let msys_bash = |root: &Path| root.join("usr").join("bin").join("bash.exe");
    if let Some(root) = roots.iter().find(|root| is_file(&msys_bash(root))) {
        let environments = [
            ("msys2", "MSYS", None),
            ("mingw64", "MINGW64", Some("mingw64")),
            ("ucrt64", "UCRT64", Some("ucrt64")),
        ];
        for (name, msystem, directory) in environments {
            // MSYS 以外は, その環境のディレクトリがあるときだけ (bash.exe の有無で調べる必要はないので, gcc を見る).
            let present = directory.is_none_or(|directory| {
                is_file(&root.join(directory).join("bin").join("gcc.exe"))
                    || is_file(&root.join(directory).join("bin").join("make.exe"))
            });
            if present {
                found.push(MingwShell {
                    name,
                    bash: msys_bash(root),
                    msystem: Some(msystem),
                });
            }
        }
    }
    let git_dirs = ["ProgramFiles", "ProgramFiles(x86)"]
        .iter()
        .filter_map(|name| var(name).map(PathBuf::from))
        .chain(var("LOCALAPPDATA").map(|dir| PathBuf::from(dir).join("Programs")));
    let git_bash = git_dirs
        .map(|dir| dir.join("Git").join("bin").join("bash.exe"))
        .find(|bash| is_file(bash));
    if let Some(bash) = git_bash {
        found.push(MingwShell {
            name: "git-bash",
            bash,
            msystem: None,
        });
    }
    let legacy = PathBuf::from("C:\\MinGW")
        .join("msys")
        .join("1.0")
        .join("bin")
        .join("bash.exe");
    if is_file(&legacy) {
        found.push(MingwShell {
            name: "mingw-msys",
            bash: legacy,
            msystem: None,
        });
    }
    found
}

/// 実際の環境で, MinGW 系の bash を探します (Windows だけ. それ以外は, 空).
///
/// # Returns
///
/// 見つかった bash.
// 実際のファイルと環境変数を読むので, カバレッジの計測からは外している (`detect_mingw` をテストしている).
#[cfg(not(tarpaulin_include))]
pub fn detect_mingw_shells() -> Vec<MingwShell> {
    if !cfg!(windows) {
        return Vec::new();
    }
    detect_mingw(|name| std::env::var(name).ok(), |path| path.is_file())
}

/// 設定から, 起動するシェルを決めます.
///
/// `shell` が MinGW 系の名前 ([`MINGW_NAMES`]) なら, 見つかった bash を, ログインシェル (`--login -i`) で起動します.
/// 環境変数 `CHERE_INVOKING=1` で, 起動したディレクトリを保ち, `MSYSTEM` (あれば) も入れます.
/// それ以外の `shell` は, そのまま使います. 無ければ `default_shell` です.
///
/// # Arguments
///
/// * `shell` - 設定の `shell`.
/// * `shell_args` - 設定の `shellArgs`. MinGW 系で空なら, `--login -i`.
/// * `detected` - 見つかった MinGW 系の bash.
/// * `default_shell` - `shell` が無いときのシェル.
///
/// # Returns
///
/// 起動するシェル. MinGW 系の名前なのに, 見つからなければ, [`Err`] (理由の文字列).
pub fn resolve(
    shell: Option<&str>,
    shell_args: &[String],
    detected: &[MingwShell],
    default_shell: &str,
) -> Result<Shell, String> {
    let Some(name) = shell else {
        return Ok(plain(default_shell, shell_args));
    };
    let lower = name.to_ascii_lowercase();
    if !MINGW_NAMES.contains(&lower.as_str()) {
        return Ok(plain(name, shell_args));
    }
    let found = if lower == "mingw" {
        ["mingw64", "mingw-msys", "git-bash"]
            .iter()
            .find_map(|wanted| detected.iter().find(|shell| shell.name == *wanted))
    } else {
        detected.iter().find(|shell| shell.name == lower)
    };
    let found = found.ok_or_else(|| {
        let names: Vec<&str> = detected.iter().map(|shell| shell.name).collect();
        format!("The shell {name:?} was not found. Found: {names:?}")
    })?;
    let args = if shell_args.is_empty() {
        vec!["--login".to_string(), "-i".to_string()]
    } else {
        shell_args.to_vec()
    };
    let mut env = vec![("CHERE_INVOKING".to_string(), "1".to_string())];
    if let Some(msystem) = found.msystem {
        env.push(("MSYSTEM".to_string(), msystem.to_string()));
    }
    Ok(Shell {
        program: found.bash.to_string_lossy().into_owned(),
        args,
        env,
    })
}

/// 引数と環境変数を足さない, そのままのシェルです.
///
/// # Arguments
///
/// * `program` - プログラム.
/// * `args` - 引数.
///
/// # Returns
///
/// シェル.
fn plain(program: &str, args: &[String]) -> Shell {
    Shell {
        program: program.to_string(),
        args: args.to_vec(),
        env: Vec::new(),
    }
}

/// 新しいタブで選べるシェルの 1 つ (右クリックのメニューに出す).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, specta::Type)]
pub struct ShellChoice {
    /// `start_pty` に渡す値 (`cmd.exe`, `git-bash` など. [`resolve`] が解釈する).
    pub value: String,
    /// メニューに出す名前.
    pub label: String,
}

/// 新しいタブで選べるシェルの一覧を作ります.
///
/// Windows は, `cmd.exe` と, 見つかった MinGW 系の bash です. ほかの OS は, 選ぶ余地がないので, 空です.
///
/// # Arguments
///
/// * `windows` - Windows か.
/// * `detected` - 見つかった MinGW 系の bash.
///
/// # Returns
///
/// 選べるシェル (メニューに出す順).
pub fn choices(windows: bool, detected: &[MingwShell]) -> Vec<ShellChoice> {
    if !windows {
        return Vec::new();
    }
    let label = |name: &str| match name {
        "msys2" => "MSYS2",
        "mingw64" => "MSYS2 MinGW64",
        "ucrt64" => "MSYS2 UCRT64",
        "git-bash" => "Git Bash",
        _ => "MinGW (MSYS 1.0)",
    };
    let mut list = vec![ShellChoice {
        value: "cmd.exe".to_string(),
        label: "cmd.exe".to_string(),
    }];
    list.extend(detected.iter().map(|shell| ShellChoice {
        value: shell.name.to_string(),
        label: label(shell.name).to_string(),
    }));
    list
}
