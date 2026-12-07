//! `shell` (MinGW 系の bash の検出と, 起動するシェルの決定) のテスト.

use rsterminal::shell::{choices, detect_mingw, resolve, MingwShell};
use std::collections::HashSet;
use std::path::{Path, PathBuf};

/// 環境変数と, あるファイルを, 決めて検出します.
fn detect(vars: &[(&str, &str)], files: &[PathBuf]) -> Vec<MingwShell> {
    let files: HashSet<PathBuf> = files.iter().cloned().collect();
    detect_mingw(
        |name| {
            vars.iter()
                .find(|(key, _)| *key == name)
                .map(|(_, value)| (*value).to_string())
        },
        |path| files.contains(path),
    )
}

fn msys_bash(root: &str) -> PathBuf {
    Path::new(root).join("usr").join("bin").join("bash.exe")
}

fn gcc(root: &str, environment: &str) -> PathBuf {
    Path::new(root)
        .join(environment)
        .join("bin")
        .join("gcc.exe")
}

fn names(found: &[MingwShell]) -> Vec<&'static str> {
    found.iter().map(|shell| shell.name).collect()
}

fn shell(name: &'static str, bash: &str, msystem: Option<&'static str>) -> MingwShell {
    MingwShell {
        name,
        bash: PathBuf::from(bash),
        msystem,
    }
}

#[test]
fn test_detect_finds_msys2_and_its_environments() {
    let files = [
        msys_bash("C:\\msys64"),
        gcc("C:\\msys64", "mingw64"),
        gcc("C:\\msys64", "ucrt64"),
    ];
    let found = detect(&[], &files);
    assert_eq!(names(&found), ["msys2", "mingw64", "ucrt64"]);
    assert_eq!(found[1].msystem, Some("MINGW64"));
    assert_eq!(found[0].bash, msys_bash("C:\\msys64"));
}

#[test]
fn test_detect_skips_environments_that_are_not_installed() {
    let found = detect(&[], &[msys_bash("C:\\msys64")]);
    assert_eq!(names(&found), ["msys2"]);
}

#[test]
fn test_detect_prefers_msys2_root_from_the_environment() {
    let found = detect(
        &[("MSYS2_ROOT", "D:\\tools\\msys2")],
        &[msys_bash("D:\\tools\\msys2"), msys_bash("C:\\msys64")],
    );
    assert_eq!(found[0].bash, msys_bash("D:\\tools\\msys2"));
}

#[test]
fn test_detect_finds_git_bash_and_legacy_mingw() {
    let git = Path::new("C:\\Program Files")
        .join("Git")
        .join("bin")
        .join("bash.exe");
    let legacy = Path::new("C:\\MinGW")
        .join("msys")
        .join("1.0")
        .join("bin")
        .join("bash.exe");
    let found = detect(
        &[("ProgramFiles", "C:\\Program Files")],
        &[git.clone(), legacy.clone()],
    );
    assert_eq!(names(&found), ["git-bash", "mingw-msys"]);
    assert_eq!(found[0].bash, git);
    assert_eq!(found[0].msystem, None);
    assert_eq!(found[1].bash, legacy);
}

#[test]
fn test_detect_finds_git_bash_in_the_user_directory() {
    let git = Path::new("C:\\Users\\u\\AppData\\Local")
        .join("Programs")
        .join("Git")
        .join("bin")
        .join("bash.exe");
    let found = detect(&[("LOCALAPPDATA", "C:\\Users\\u\\AppData\\Local")], &[git]);
    assert_eq!(names(&found), ["git-bash"]);
}

#[test]
fn test_detect_finds_nothing_when_nothing_is_installed() {
    assert!(detect(&[], &[]).is_empty());
}

fn all() -> Vec<MingwShell> {
    vec![
        shell("msys2", "msys-bash", Some("MSYS")),
        shell("mingw64", "mingw-bash", Some("MINGW64")),
        shell("git-bash", "git-bash-exe", None),
    ]
}

#[test]
fn test_resolve_without_a_shell_uses_the_default() {
    let resolved = resolve(None, &["-l".to_string()], &[], "/bin/zsh").unwrap();
    assert_eq!(resolved.program, "/bin/zsh");
    assert_eq!(resolved.args, ["-l"]);
    assert!(resolved.env.is_empty());
}

#[test]
fn test_resolve_keeps_a_plain_path_as_is() {
    let resolved = resolve(Some("C:\\Windows\\cmd.exe"), &[], &all(), "x").unwrap();
    assert_eq!(resolved.program, "C:\\Windows\\cmd.exe");
    assert!(resolved.args.is_empty() && resolved.env.is_empty());
}

#[test]
fn test_resolve_mingw_name_starts_a_login_bash() {
    let resolved = resolve(Some("MinGW64"), &[], &all(), "x").unwrap();
    assert_eq!(resolved.program, "mingw-bash");
    assert_eq!(resolved.args, ["--login", "-i"]);
    assert_eq!(
        resolved.env,
        [
            ("CHERE_INVOKING".to_string(), "1".to_string()),
            ("MSYSTEM".to_string(), "MINGW64".to_string())
        ]
    );
}

#[test]
fn test_resolve_uses_the_configured_arguments_for_mingw() {
    let args = ["-l".to_string()];
    let resolved = resolve(Some("git-bash"), &args, &all(), "x").unwrap();
    assert_eq!(resolved.args, ["-l"]);
    // Git Bash は MSYSTEM をログインのスクリプトが決めるので, 入れない
    assert_eq!(
        resolved.env,
        [("CHERE_INVOKING".to_string(), "1".to_string())]
    );
}

#[test]
fn test_resolve_mingw_alias_picks_the_first_found() {
    assert_eq!(
        resolve(Some("mingw"), &[], &all(), "x").unwrap().program,
        "mingw-bash"
    );
    let only_git = [shell("git-bash", "git-bash-exe", None)];
    assert_eq!(
        resolve(Some("mingw"), &[], &only_git, "x").unwrap().program,
        "git-bash-exe"
    );
    let legacy = [shell("mingw-msys", "legacy-bash", None)];
    assert_eq!(
        resolve(Some("mingw"), &[], &legacy, "x").unwrap().program,
        "legacy-bash"
    );
}

#[test]
fn test_resolve_fails_when_the_named_shell_is_not_found() {
    let error = resolve(Some("ucrt64"), &[], &all(), "x").unwrap_err();
    assert!(
        error.contains("ucrt64") && error.contains("msys2"),
        "{error}"
    );
    assert!(resolve(Some("mingw"), &[], &[], "x").is_err());
}

#[test]
fn test_choices_lists_cmd_and_the_found_mingw_shells_on_windows() {
    let list = choices(true, &all());
    let pairs: Vec<(&str, &str)> = list
        .iter()
        .map(|choice| (choice.value.as_str(), choice.label.as_str()))
        .collect();
    assert_eq!(
        pairs,
        [
            ("cmd.exe", "cmd.exe"),
            ("msys2", "MSYS2"),
            ("mingw64", "MSYS2 MinGW64"),
            ("git-bash", "Git Bash"),
        ]
    );
    let more = [
        shell("ucrt64", "u", Some("UCRT64")),
        shell("mingw-msys", "m", None),
    ];
    let labels: Vec<String> = choices(true, &more).into_iter().map(|c| c.label).collect();
    assert_eq!(labels, ["cmd.exe", "MSYS2 UCRT64", "MinGW (MSYS 1.0)"]);
}

#[test]
fn test_choices_is_empty_on_other_os() {
    assert!(choices(false, &all()).is_empty());
}

#[test]
fn test_every_choice_can_be_resolved() {
    for choice in choices(true, &all()) {
        assert!(
            resolve(Some(&choice.value), &[], &all(), "x").is_ok(),
            "{}",
            choice.value
        );
    }
}
