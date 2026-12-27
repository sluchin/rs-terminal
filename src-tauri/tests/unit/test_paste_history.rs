//! `paste_history.rs` の単体テスト.

use super::*;

/// 一時ディレクトリの中の保存先を指す履歴.
fn history() -> (PasteHistory, PathBuf, tempfile::TempDir) {
    let dir = tempfile::tempdir().expect("tempdir");
    let path = dir.path().join("rsterminal").join("paste_history.json");
    (PasteHistory::new(Some(path.clone())), path, dir)
}

#[test]
fn test_add_saves_newest_first_without_duplicates() {
    let (history, path, _dir) = history();
    for text in ["a", "b\nc", "a"] {
        history.add(text, true).expect("add");
    }
    assert_eq!(history.list(true), ["a", "b\nc"]);
    // 別に起動したアプリも, 同じファイルを読む
    assert_eq!(PasteHistory::new(Some(path)).list(true), ["a", "b\nc"]);
}

#[cfg(unix)]
#[test]
fn test_saved_file_is_readable_only_by_the_user() {
    use std::os::unix::fs::PermissionsExt;
    let (history, path, _dir) = history();
    history.add("secret", true).expect("add");
    let mode = std::fs::metadata(path).expect("metadata").permissions();
    assert_eq!(mode.mode() & 0o777, 0o600);
}

#[test]
fn test_add_skips_blank_and_too_long_texts_and_keeps_the_newest() {
    let (history, _path, _dir) = history();
    history.add(" \n", true).expect("blank");
    history
        .add(&"x".repeat(MAX_LENGTH + 1), true)
        .expect("long");
    assert!(history.list(true).is_empty());
    for i in 0..=MAX_ENTRIES {
        history.add(&format!("t{i}"), true).expect("add");
    }
    let entries = history.list(true);
    assert_eq!(entries.len(), MAX_ENTRIES);
    assert_eq!(entries[0], format!("t{MAX_ENTRIES}"));
    assert!(!entries.contains(&"t0".to_string()));
}

#[test]
fn test_without_saving_keeps_it_in_memory_and_removes_the_file() {
    let (history, path, _dir) = history();
    history.add("saved", true).expect("add");
    history.add("memory", false).expect("add");
    assert!(!path.exists());
    assert_eq!(history.list(false), ["memory"]);
}

#[test]
fn test_without_a_location_keeps_it_in_memory() {
    let history = PasteHistory::new(None);
    history.add("a", true).expect("add");
    assert_eq!(history.list(true), ["a"]);
    history.clear().expect("clear");
    assert!(history.list(true).is_empty());
}

#[test]
fn test_remove_deletes_only_the_given_texts() {
    let (history, path, _dir) = history();
    for text in ["a", "b", "c"] {
        history.add(text, true).expect("add");
    }
    history
        .remove(&["a".to_string(), "c".to_string()], true)
        .expect("remove");
    assert_eq!(PasteHistory::new(Some(path)).list(true), ["b"]);
}

#[test]
fn test_clear_removes_the_file() {
    let (history, path, _dir) = history();
    history.clear().expect("nothing to remove");
    history.add("a", true).expect("add");
    history.clear().expect("clear");
    assert!(!path.exists());
}

#[test]
fn test_an_unreadable_or_malformed_file_is_empty() {
    let (history, path, _dir) = history();
    std::fs::create_dir_all(&path).expect("directory in place of the file");
    assert!(history.list(true).is_empty());
    assert!(history
        .add("a", true)
        .expect_err("cannot replace a directory")
        .contains("Could not save"));
    assert!(history
        .clear()
        .expect_err("cannot remove a directory")
        .contains("Could not remove"));
    std::fs::remove_dir(&path).expect("remove");
    std::fs::write(&path, "{").expect("write");
    assert!(history.list(true).is_empty());
}

#[test]
fn test_default_location_is_in_the_config_directory() {
    let path = PasteHistory::default_location().path.expect("path");
    assert!(path.ends_with("rsterminal/paste_history.json"));
}

#[test]
fn test_record_follows_the_saved_setting() {
    let (history, path, _dir) = history();
    assert!(history.recording());
    history.set_recording(false).expect("off");
    history.record("secret", true).expect("record");
    assert!(history.list(true).is_empty());
    // 別に起動したアプリと, 次の起動でも, 止まったまま
    assert!(!PasteHistory::new(Some(path)).recording());
    history.set_recording(true).expect("on");
    history.record("text", true).expect("record");
    assert_eq!(history.list(true), ["text"]);

    let nowhere = PasteHistory::new(None);
    nowhere.set_recording(false).expect("off");
    assert!(!nowhere.recording());
}

#[test]
fn does_not_import_removed_or_skipped_texts() {
    let history = PasteHistory::new(None);
    history.import("a", false).unwrap();
    history.remove(&["a".to_string()], false).unwrap();
    history.skip("b");
    history.import("a", false).unwrap();
    history.import("b", false).unwrap();
    assert!(history.list(false).is_empty());
    // 利用者が足せば, また取り込む
    history.add("a", false).unwrap();
    assert_eq!(history.list(false), ["a"]);
    history.clear().unwrap();
    history.import("a", false).unwrap();
    assert!(history.list(false).is_empty());
}

#[test]
fn does_not_reorder_by_importing_the_same_clipboard_again() {
    let history = PasteHistory::new(None);
    history.add("old", false).unwrap();
    history.import("clip", false).unwrap();
    // 履歴の古い項目を貼ると, 先頭に移る
    history.record("old", false).unwrap();
    // クリップボードが同じままなら, ウィンドウに戻っても, 順番は変わらない
    history.import("clip", false).unwrap();
    assert_eq!(history.list(false), ["old", "clip"]);
}
