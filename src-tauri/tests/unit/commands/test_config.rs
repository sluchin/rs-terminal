//! `commands/config.rs` の単体テスト.

use super::*;
use crate::config::Config;
use tauri::Manager;

#[test]
fn test_load_config_reads_the_managed_path() {
    let dir = tempfile::tempdir().expect("tempdir");
    let path = dir.path().join("config.json");
    std::fs::write(&path, r#"{ "fontSize": 18 }"#).expect("write");
    let app = tauri::test::mock_app();
    app.manage(ConfigPath(Some(path)));
    app.manage(PasteHistory::new(None));
    let result = load_config(app.state(), app.state());
    assert_eq!(result.config.font_size, 18);
    assert_eq!(result.error, None);
}

#[test]
fn test_load_config_without_a_path_gives_the_default() {
    let app = tauri::test::mock_app();
    app.manage(ConfigPath(None));
    app.manage(PasteHistory::new(None));
    assert_eq!(
        load_config(app.state(), app.state()).config,
        Config::default()
    );
}

#[test]
fn test_load_config_discards_the_history_files_when_saving_is_off() {
    let dir = tempfile::tempdir().expect("tempdir");
    let config = dir.path().join("config.json");
    std::fs::write(&config, r#"{ "savePasteHistory": false }"#).expect("write");
    let file = dir.path().join("paste_history.json");
    std::fs::write(&file, r#"["secret"]"#).expect("write");
    let app = tauri::test::mock_app();
    app.manage(ConfigPath(Some(config)));
    app.manage(PasteHistory::new(Some(file.clone())));
    load_config(app.state(), app.state());
    assert!(!file.exists());
    // 消せなくても, 設定は返す
    std::fs::create_dir(&file).expect("directory in place of the file");
    assert!(
        !load_config(app.state(), app.state())
            .config
            .save_paste_history
    );
}
