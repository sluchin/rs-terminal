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
    let result = load_config(app.state());
    assert_eq!(result.config.font_size, 18);
    assert_eq!(result.error, None);
}

#[test]
fn test_load_config_without_a_path_gives_the_default() {
    let app = tauri::test::mock_app();
    app.manage(ConfigPath(None));
    assert_eq!(load_config(app.state()).config, Config::default());
}
