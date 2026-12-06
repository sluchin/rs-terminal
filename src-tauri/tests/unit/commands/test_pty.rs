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
    let handle = app.handle().clone();

    let (out_tx, out_rx) = mpsc::channel::<String>();
    handle.listen(EVENT_OUTPUT, move |event| {
        let _ = out_tx.send(event.payload().to_string());
    });
    let (exit_tx, exit_rx) = mpsc::channel::<()>();
    handle.listen(EVENT_EXIT, move |_| {
        let _ = exit_tx.send(());
    });

    start_pty(handle.clone(), app.state(), 24, 80).expect("start");
    resize_pty(app.state(), 30, 100).expect("resize");
    write_pty(app.state(), "echo rsterminal-marker\n".to_string()).expect("write");
    // シェルがエコーするので、出力のイベントが届く
    let mut all = String::new();
    while !all.contains("rsterminal-marker") {
        all.push_str(
            &out_rx
                .recv_timeout(Duration::from_secs(10))
                .expect("出力のイベント"),
        );
    }
    write_pty(app.state(), "exit\n".to_string()).expect("write exit");
    exit_rx
        .recv_timeout(Duration::from_secs(10))
        .expect("終了のイベント");
    stop_pty(app.state());
    assert!(write_pty(app.state(), "x".to_string()).is_err());
}

/// `build.rs` の `COMMANDS` に書いたコマンドが, すべて `capabilities/default.json` で許可されている.
#[test]
fn test_capabilities_allow_every_command() {
    let build_rs = include_str!("../../../build.rs");
    let capabilities = include_str!("../../../capabilities/default.json");
    let start = build_rs.find("const COMMANDS").expect("COMMANDS");
    let list = &build_rs[start..build_rs[start..].find("];").expect("]") + start];
    let names: Vec<&str> = list.split('"').skip(1).step_by(2).collect();
    assert!(!names.is_empty());
    for name in names {
        let permission = format!("\"allow-{}\"", name.replace('_', "-"));
        assert!(capabilities.contains(&permission), "{permission} が無い");
    }
}
