//! `commands/paste_history.rs` の単体テスト.

use super::*;
use tauri::Manager;

#[test]
fn test_commands_add_load_and_clear() {
    let app = tauri::test::mock_app();
    app.manage(PasteHistory::new(None));
    add_paste_history(app.state(), "a".to_string(), false).expect("add");
    assert_eq!(load_paste_history(app.state(), false), ["a"]);
    add_paste_history(app.state(), "b".to_string(), false).expect("add");
    remove_paste_history(app.state(), vec!["b".to_string()], false).expect("remove");
    assert_eq!(load_paste_history(app.state(), false), ["a"]);
    clear_paste_history(app.state(), false).expect("clear");
    assert!(load_paste_history(app.state(), false).is_empty());
}

#[test]
fn test_commands_stop_and_resume_recording() {
    let app = tauri::test::mock_app();
    app.manage(PasteHistory::new(None));
    set_paste_recording(app.state(), false).expect("off");
    assert!(!paste_recording(app.state()));
    record_paste_history(app.state(), "a".to_string(), false).expect("record");
    assert!(load_paste_history(app.state(), false).is_empty());
    set_paste_recording(app.state(), true).expect("on");
    record_paste_history(app.state(), "a".to_string(), false).expect("record");
    assert_eq!(load_paste_history(app.state(), false), ["a"]);
}

#[test]
fn test_commands_import_except_skipped_texts() {
    let app = tauri::test::mock_app();
    app.manage(PasteHistory::new(None));
    skip_paste_history(app.state(), "a".to_string(), false).expect("skip");
    import_paste_history(app.state(), "a".to_string(), false).expect("import");
    import_paste_history(app.state(), "b".to_string(), false).expect("import");
    assert_eq!(load_paste_history(app.state(), false), ["b"]);
}
