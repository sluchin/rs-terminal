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
    clear_paste_history(app.state()).expect("clear");
    assert!(load_paste_history(app.state(), false).is_empty());
}
