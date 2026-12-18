//! `commands/session_log.rs` の単体テスト.

use super::*;
use tauri::Manager;

/// 設定ファイル (`config_json`) を指す状態を持つ, 試験用のアプリ.
fn app_with(config_json: &str) -> (tauri::App<tauri::test::MockRuntime>, tempfile::TempDir) {
    let app = tauri::test::mock_app();
    app.manage(LogState::default());
    let dir = tempfile::tempdir().expect("tempdir");
    let config_file = dir.path().join("config.json");
    std::fs::write(&config_file, config_json).expect("write config");
    app.manage(ConfigPath(Some(config_file)));
    (app, dir)
}

#[test]
fn test_start_log_records_until_stopped() {
    let (app, dir) = app_with(r#"{ "logPlain": true, "logAppend": false }"#);
    let path = dir.path().join("out.log");
    std::fs::write(&path, "old").expect("write");
    start_log(
        app.state(),
        app.state(),
        4,
        path.to_string_lossy().to_string(),
    )
    .expect("start");
    assert!(is_logging(app.state(), 4));
    assert!(!is_logging(app.state(), 5));
    app.state::<LogState>().record(4, "\x1b[1mhello\x1b[0m\r\n");
    stop_log(app.state(), 4);
    assert!(!is_logging(app.state(), 4));
    stop_log(app.state(), 4);
    assert_eq!(std::fs::read_to_string(&path).expect("read"), "hello\n");
}

#[test]
fn test_start_log_stamps_lines_and_appends_by_the_settings() {
    let (app, dir) = app_with(r#"{ "logPlain": false, "logTimestamp": true }"#);
    let path = dir.path().join("out.log");
    std::fs::write(&path, "old\n").expect("write");
    start_log(
        app.state(),
        app.state(),
        1,
        path.to_string_lossy().to_string(),
    )
    .expect("start");
    app.state::<LogState>().record(1, "x\n");
    stop_log(app.state(), 1);
    let text = std::fs::read_to_string(&path).expect("read");
    let (old, new) = text.split_once('\n').expect("two lines");
    assert_eq!(old, "old");
    // [YYYY-MM-DD HH:MM:SS] x
    assert!(new.starts_with('[') && new.ends_with("] x\n"), "{new:?}");
    assert_eq!(new.len(), "[2026-12-14 09:30:00] x\n".len());
}

#[test]
fn test_start_log_reports_a_file_that_cannot_be_opened() {
    let (app, dir) = app_with("{}");
    let path = dir.path().join("none").join("out.log");
    let error = start_log(
        app.state(),
        app.state(),
        1,
        path.to_string_lossy().to_string(),
    )
    .expect_err("error");
    assert!(error.contains("Could not open the log file"));
    assert!(!is_logging(app.state(), 1));
}
