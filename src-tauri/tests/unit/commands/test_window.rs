//! `commands/window.rs` の単体テスト.

use super::*;

/// 名前は, 2 番から順に振ります (最初のウィンドウが 1 番).
#[test]
fn test_next_label_counts_from_two() {
    let counter = WindowCounter::default();
    assert_eq!(counter.next_label(), "w2");
    assert_eq!(counter.next_label(), "w3");
    assert_eq!(counter.next_label(), "w4");
}

/// 最初のウィンドウの名前は, 設定 (`tauri.conf.json`) の既定の `main` で, 新しいウィンドウの名前とは別です.
#[test]
fn test_main_label_is_distinct_from_new_labels() {
    let counter = WindowCounter::default();
    assert_eq!(MAIN_LABEL, "main");
    assert_ne!(counter.next_label(), MAIN_LABEL);
}

/// 新しいウィンドウの権限 (`capabilities/default.json`) が, 名前 (`w2`, `w3`, ...) に当たることを確かめます.
/// 当たらないと, 新しいウィンドウで, コマンドを呼べません.
#[test]
fn test_capability_covers_the_new_window_labels() {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"));
    let capabilities = std::fs::read_to_string(root.join("capabilities/default.json")).unwrap();
    assert!(capabilities.contains("\"main\""));
    assert!(capabilities.contains("\"w*\""));
}

#[test]
fn names_the_history_window_after_its_owner() {
    assert_eq!(history_label("w2"), "history-w2");
}

#[test]
fn test_open_admin_passes_the_shell_and_reports_the_result() {
    use std::path::PathBuf;
    use std::sync::Mutex;

    static CALLS: Mutex<Vec<(PathBuf, Vec<String>)>> = Mutex::new(Vec::new());
    fn record(program: &Path, args: &[&str]) -> Result<Elevated, String> {
        let args = args.iter().map(ToString::to_string).collect();
        CALLS.lock().unwrap().push((program.to_path_buf(), args));
        Ok(Elevated::Started)
    }
    let program = Path::new("/opt/rsterminal");
    assert_eq!(open_admin(program, "cmd.exe", record), Ok(true));
    assert_eq!(
        *CALLS.lock().unwrap(),
        [(
            program.to_path_buf(),
            vec!["--shell".to_string(), "cmd.exe".to_string()]
        )]
    );
    // 確認の画面でやめたときと, 起動できなかったとき
    assert_eq!(
        open_admin(program, "cmd.exe", |_, _| Ok(Elevated::Cancelled)),
        Ok(false)
    );
    let failed = open_admin(program, "cmd.exe", |_, _| Err("denied".to_string()));
    assert_eq!(failed, Err("denied".to_string()));
}
