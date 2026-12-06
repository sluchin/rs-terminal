//! `commands/pty.rs` の単体テスト.

use super::*;
use std::sync::mpsc;
use std::time::Duration;
use tauri::{Listener, Manager};

#[cfg(unix)]
#[test]
fn test_start_write_resize_and_stop() {
    let app = tauri::test::mock_app();
    app.manage(PtyState::default());
    // 設定ファイルは、一時ディレクトリに置く (利用者の本物の設定に左右されないように)
    let config_dir = tempfile::tempdir().expect("tempdir");
    let config_file = config_dir.path().join("config.json");
    std::fs::write(&config_file, r#"{ "shell": "/bin/sh", "cwd": "/tmp" }"#).expect("write config");
    app.manage(ConfigPath(Some(config_file)));
    let handle = app.handle().clone();

    let (out_tx, out_rx) = mpsc::channel::<String>();
    handle.listen(EVENT_OUTPUT, move |event| {
        let _ = out_tx.send(event.payload().to_string());
    });
    let (exit_tx, exit_rx) = mpsc::channel::<String>();
    handle.listen(EVENT_EXIT, move |event| {
        let _ = exit_tx.send(event.payload().to_string());
    });

    start_pty(handle.clone(), app.state(), app.state(), 7, 24, 80).expect("start");
    resize_pty(app.state(), 7, 30, 100).expect("resize");
    write_pty(app.state(), 7, "echo rsterminal-marker\n".to_string()).expect("write");
    // シェルがエコーするので、出力のイベントが ID つきで届く
    let mut all = String::new();
    while !all.contains("rsterminal-marker") {
        all.push_str(
            &out_rx
                .recv_timeout(Duration::from_secs(10))
                .expect("出力のイベント"),
        );
    }
    assert!(all.contains(r#""id":7"#));
    write_pty(app.state(), 7, "exit\n".to_string()).expect("write exit");
    let exit = exit_rx
        .recv_timeout(Duration::from_secs(10))
        .expect("終了のイベント");
    assert_eq!(exit, r#"{"id":7}"#);
    stop_pty(app.state(), 7);
    assert!(write_pty(app.state(), 7, "x".to_string()).is_err());
}
