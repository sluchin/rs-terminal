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
    history.skip("password", true).expect("skip");
    // 鍵と, ハッシュのファイルも同じ
    for file in [
        path.clone(),
        path.with_extension("key"),
        exclusion_file(&path),
    ] {
        let mode = std::fs::metadata(file).expect("metadata").permissions();
        assert_eq!(mode.mode() & 0o777, 0o600);
    }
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
    history.clear(true).expect("clear");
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
    history.clear(true).expect("nothing to remove");
    history.add("a", true).expect("add");
    history.clear(true).expect("clear");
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
        .clear(true)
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
    history.skip("b", false).unwrap();
    history.import("a", false).unwrap();
    history.import("b", false).unwrap();
    assert!(history.list(false).is_empty());
    // 利用者が足せば, また取り込む
    history.add("a", false).unwrap();
    assert_eq!(history.list(false), ["a"]);
    history.clear(false).unwrap();
    history.import("a", false).unwrap();
    assert!(history.list(false).is_empty());
}

#[test]
fn does_not_reorder_by_importing_the_same_clipboard_again() {
    let history = PasteHistory::new(None);
    history.import("old", false).unwrap();
    // 端末でコピーしてから, 別の文字列を追加する
    history.record("copied", false).unwrap();
    history.add("added", false).unwrap();
    // クリップボードが同じままなら, ウィンドウに戻っても, 順番は変わらない
    history.import("copied", false).unwrap();
    assert_eq!(history.list(false), ["added", "copied", "old"]);
    // 保存しない設定でも, 保存するファイルが無いときは同じ
    history.record("copied", true).unwrap();
    history.import("copied", true).unwrap();
    assert_eq!(history.list(true)[0], "copied");
}

#[test]
fn keeps_removed_texts_and_the_order_after_a_restart() {
    let (first, path, _dir) = history();
    first.import("secret", true).unwrap();
    first.remove(&["secret".to_string()], true).unwrap();
    first.skip("password", true).unwrap();
    let restarted = PasteHistory::new(Some(path.clone()));
    for text in ["secret", "password", "secret"] {
        restarted.import(text, true).unwrap();
    }
    assert!(restarted.list(true).is_empty());
    // ハッシュだけを保存する
    let excluded = std::fs::read_to_string(exclusion_file(&path)).unwrap();
    assert!(!excluded.contains("secret"));

    restarted.import("A", true).unwrap();
    restarted.add("B", true).unwrap();
    PasteHistory::new(Some(path)).import("A", true).unwrap();
    assert_eq!(restarted.list(true), ["B", "A"]);
}

#[test]
fn discards_every_file_but_the_recording_marker() {
    let (history, path, _dir) = history();
    history.import("a", true).unwrap();
    history.skip("b", true).unwrap();
    std::fs::write(backup(&path), "x").unwrap();
    history.set_recording(false).unwrap();
    history.set_saving(false).unwrap();
    for file in [
        path.clone(),
        backup(&path),
        exclusion_file(&path),
        seen_file(&path),
        path.with_extension("key"),
    ] {
        assert!(!file.exists(), "{}", file.display());
    }
    assert!(!history.recording());
    PasteHistory::new(None).set_saving(false).unwrap();
}

#[test]
fn keeps_a_malformed_history_file() {
    let (history, path, _dir) = history();
    history.add("first", true).unwrap();
    std::fs::write(&path, "[\"keep\",]").unwrap();
    history.add("new", true).unwrap();
    assert_eq!(history.list(true), ["new"]);
    assert_eq!(
        std::fs::read_to_string(backup(&path)).unwrap(),
        "[\"keep\",]"
    );
    // 残す先に書けなければ, 元のファイルを上書きしない
    std::fs::remove_file(backup(&path)).unwrap();
    std::fs::create_dir(backup(&path)).unwrap();
    std::fs::write(&path, "{").unwrap();
    assert!(history.add("x", true).is_err());
    assert_eq!(std::fs::read_to_string(&path).unwrap(), "{");
}

#[test]
fn imports_again_when_it_cannot_remember_the_clipboard() {
    let (history, path, _dir) = history();
    std::fs::create_dir_all(seen_file(&path)).unwrap();
    history.import("a", true).unwrap();
    history.add("b", true).unwrap();
    history.import("a", true).unwrap();
    assert_eq!(history.list(true), ["a", "b"]);
}

#[test]
fn removes_even_when_the_exclusions_cannot_be_saved() {
    let (history, path, _dir) = history();
    history.add("a", true).unwrap();
    history.add("secret", true).unwrap();
    std::fs::create_dir(exclusion_file(&path)).unwrap();
    assert!(history.remove(&["secret".to_string()], true).is_err());
    assert_eq!(history.list(true), ["a"]);
    assert!(history.clear(true).is_err());
    assert!(!path.exists());
}

#[test]
fn hashes_with_a_key_of_this_machine() {
    let (first, path, _dir) = history();
    let (second, other, _other_dir) = history();
    first.skip("password", true).unwrap();
    second.skip("password", true).unwrap();
    let read = |path: &Path| std::fs::read_to_string(exclusion_file(path)).unwrap();
    assert_ne!(read(&path), read(&other));

    // 鍵が無くなったら, 前の鍵のハッシュは消して, 作り直す
    std::fs::remove_file(path.with_extension("key")).unwrap();
    first.import("x", true).unwrap();
    assert!(!exclusion_file(&path).exists());

    // 鍵を保存できないときは, 起動している間だけの鍵を使う
    std::fs::remove_file(path.with_extension("key")).unwrap();
    std::fs::create_dir(path.with_extension("key")).unwrap();
    first.skip("y", true).unwrap();
    first.import("y", true).unwrap();
    assert!(!first.list(true).contains(&"y".to_string()));
}

#[test]
fn does_not_write_while_the_setting_forbids_saving() {
    let (history, path, _dir) = history();
    history.add("saved", true).unwrap();
    history.set_saving(false).unwrap();
    // 古い設定のままのウィンドウが, 保存を頼んでも書かない
    history.import("a", true).unwrap();
    history.record("b", true).unwrap();
    history.skip("c", true).unwrap();
    assert_eq!(history.list(true), ["b", "a"]);
    let files = std::fs::read_dir(path.parent().unwrap()).unwrap().count();
    assert_eq!(files, 0);
    history.set_saving(true).unwrap();
    history.add("d", true).unwrap();
    assert!(path.exists());
}

#[test]
fn leaves_no_hash_while_not_recording() {
    let (history, path, _dir) = history();
    history.set_recording(false).unwrap();
    history.import("password", true).unwrap();
    assert!(!seen_file(&path).exists());
}

#[test]
fn keeps_a_history_file_which_is_not_utf8() {
    let (history, path, _dir) = history();
    history.add("first", true).unwrap();
    std::fs::write(&path, [0xff, 0xfe]).unwrap();
    history.add("new", true).unwrap();
    assert_eq!(std::fs::read(backup(&path)).unwrap(), [0xff, 0xfe]);
}
