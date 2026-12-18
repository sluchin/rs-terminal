//! `config.rs` の単体テスト.

use super::*;

/// 一時ディレクトリに, 設定ファイルを書きます.
fn write_config(text: &str) -> (tempfile::TempDir, PathBuf) {
    let dir = tempfile::tempdir().expect("tempdir");
    let path = dir.path().join("config.json");
    std::fs::write(&path, text).expect("write");
    (dir, path)
}

#[test]
fn test_default_config_is_within_the_limits() {
    let config = Config::default();
    assert_eq!(config.clone().sanitized(), config);
}

#[test]
fn test_sanitized_clamps_the_font_size() {
    let small = Config {
        font_size: 1,
        ..Config::default()
    };
    let large = Config {
        font_size: 999,
        ..Config::default()
    };
    assert_eq!(small.sanitized().font_size, MIN_FONT_SIZE);
    assert_eq!(large.sanitized().font_size, MAX_FONT_SIZE);
}

#[test]
fn test_sanitized_limits_the_scrollback() {
    let large = Config {
        scrollback: MAX_SCROLLBACK + 1,
        ..Config::default()
    };
    let none = Config {
        scrollback: 0,
        ..Config::default()
    };
    assert_eq!(large.sanitized().scrollback, MAX_SCROLLBACK);
    assert_eq!(none.sanitized().scrollback, 0);
}

#[test]
fn test_sanitized_drops_empty_shell_and_cwd() {
    let config = Config {
        shell: Some(String::new()),
        cwd: Some(String::new()),
        ..Config::default()
    };
    let config = config.sanitized();
    assert_eq!(config.shell, None);
    assert_eq!(config.cwd, None);
}

#[test]
fn test_load_from_without_a_path_gives_the_default() {
    assert_eq!(
        load_from(None),
        ConfigResult {
            config: Config::default(),
            error: None
        }
    );
}

#[test]
fn test_load_from_a_missing_file_gives_the_default_without_an_error() {
    let dir = tempfile::tempdir().expect("tempdir");
    let result = load_from(Some(&dir.path().join("none.json")));
    assert_eq!(result.config, Config::default());
    assert_eq!(result.error, None);
}

#[test]
fn test_load_from_reads_the_given_items_and_keeps_the_default_for_the_rest() {
    let (_dir, path) = write_config(
        r#"{ "fontSize": 20, "shell": "/bin/zsh", "shellArgs": ["-l"], "cwd": "~/work" }"#,
    );
    let result = load_from(Some(&path));
    assert_eq!(result.error, None);
    assert_eq!(result.config.font_size, 20);
    assert_eq!(result.config.shell.as_deref(), Some("/bin/zsh"));
    assert_eq!(result.config.shell_args, vec!["-l".to_string()]);
    assert_eq!(result.config.cwd.as_deref(), Some("~/work"));
    assert_eq!(result.config.background, Config::default().background);
}

#[test]
fn test_load_from_reads_a_part_of_the_keybindings() {
    let (_dir, path) =
        write_config(r#"{ "keybindings": { "newTab": "Ctrl+T", "closePane": "" } }"#);
    let result = load_from(Some(&path));
    assert_eq!(result.error, None);
    let keys = result.config.keybindings;
    assert_eq!(keys.new_tab, "Ctrl+T");
    assert_eq!(keys.close_pane, "");
    assert_eq!(keys.split_row, Keybindings::default().split_row);
}

#[test]
fn test_load_from_clamps_the_values() {
    let (_dir, path) = write_config(r#"{ "fontSize": 500 }"#);
    assert_eq!(load_from(Some(&path)).config.font_size, MAX_FONT_SIZE);
}

#[test]
fn test_load_from_a_broken_file_gives_the_default_and_the_reason() {
    let (_dir, path) = write_config("{ not json");
    let result = load_from(Some(&path));
    assert_eq!(result.config, Config::default());
    assert!(result.error.expect("error").contains("is malformed"));
}

#[test]
fn test_load_from_an_unreadable_path_gives_the_default_and_the_reason() {
    // ディレクトリは, ファイルとして読めない
    let dir = tempfile::tempdir().expect("tempdir");
    let result = load_from(Some(dir.path()));
    assert_eq!(result.config, Config::default());
    assert!(result.error.expect("error").contains("Could not read"));
}

#[test]
fn test_default_location_ends_with_the_app_config_file() {
    if let Some(path) = ConfigPath::default_location().0 {
        assert!(path.ends_with("rsterminal/config.json"));
    }
}

#[test]
fn test_resolve_cwd() {
    let home = Some(PathBuf::from("/home/u"));
    assert_eq!(resolve_cwd(None, home.clone()), home);
    assert_eq!(resolve_cwd(Some("~"), home.clone()), home);
    assert_eq!(
        resolve_cwd(Some("~/work"), home.clone()),
        Some(PathBuf::from("/home/u/work"))
    );
    assert_eq!(resolve_cwd(Some("/tmp"), home), Some(PathBuf::from("/tmp")));
    // ホームが分からないときは, `~` を置き換えずに, そのまま使う
    assert_eq!(
        resolve_cwd(Some("~/work"), None),
        Some(PathBuf::from("~/work"))
    );
    assert_eq!(resolve_cwd(None, None), None);
}
