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
    app.manage(LogState::default());
    // 設定ファイルは, 一時ディレクトリに置く (利用者の本物の設定に左右されないように)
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

    // 出力を記録して, シェルの終了で記録が止まることも確かめる
    let log_file = config_dir.path().join("out.log");
    app.state::<LogState>().start(
        7,
        crate::session_log::SessionLog::new(
            Box::new(crate::session_log::open_log_file(&log_file, false).expect("log file")),
            true,
            None,
        ),
    );
    start_pty(handle.clone(), app.state(), app.state(), 7, 24, 80, None).expect("start");
    resize_pty(app.state(), 7, 30, 100).expect("resize");
    write_pty(app.state(), 7, "echo rsterminal-marker\n".to_string()).expect("write");
    // シェルがエコーするので, 出力のイベントが ID つきで届く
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
    assert!(!app.state::<LogState>().is_active(7));
    assert!(std::fs::read_to_string(&log_file)
        .expect("read log")
        .contains("rsterminal-marker"));
    stop_pty(app.state(), app.state(), 7);
    assert!(write_pty(app.state(), 7, "x".to_string()).is_err());
}

#[cfg(unix)]
#[test]
fn test_start_pty_with_a_chosen_shell_ignores_the_configured_shell() {
    let app = tauri::test::mock_app();
    app.manage(PtyState::default());
    app.manage(LogState::default());
    let config_dir = tempfile::tempdir().expect("tempdir");
    let config_file = config_dir.path().join("config.json");
    // 設定のシェルは, 存在しない. 選んだシェルが使われれば, 起動できる.
    std::fs::write(
        &config_file,
        r#"{ "shell": "/nonexistent/rsterminal-shell", "shellArgs": ["--bad"] }"#,
    )
    .expect("write config");
    app.manage(ConfigPath(Some(config_file)));
    let handle = app.handle().clone();
    start_pty(
        handle,
        app.state(),
        app.state(),
        8,
        24,
        80,
        Some("/bin/sh".to_string()),
    )
    .expect("start");
    stop_pty(app.state(), app.state(), 8);
}

#[test]
fn test_start_pty_with_an_unknown_mingw_name_fails() {
    let app = tauri::test::mock_app();
    app.manage(PtyState::default());
    app.manage(LogState::default());
    app.manage(ConfigPath(None));
    let handle = app.handle().clone();
    let result = start_pty(
        handle,
        app.state(),
        app.state(),
        9,
        24,
        80,
        Some("git-bash".to_string()),
    );
    // Windows 以外には, MinGW 系のシェルが無い
    #[cfg(not(windows))]
    assert!(result.expect_err("not found").contains("git-bash"));
    #[cfg(windows)]
    let _ = result;
}

#[cfg(unix)]
#[test]
fn test_start_pty_uses_the_initial_shell_only_for_the_first_terminal() {
    let app = tauri::test::mock_app();
    app.manage(PtyState::default());
    app.manage(LogState::default());
    let args = ["rsterminal", "--shell", "/bin/sh"].map(String::from);
    app.manage(InitialShell::from_args(args));
    let config_dir = tempfile::tempdir().expect("tempdir");
    let config_file = config_dir.path().join("config.json");
    // 設定のシェルは, 存在しない. 引数のシェルが使われれば, 起動できる.
    std::fs::write(
        &config_file,
        r#"{ "shell": "/nonexistent/rsterminal-shell" }"#,
    )
    .expect("write config");
    app.manage(ConfigPath(Some(config_file)));
    let handle = app.handle().clone();
    start_pty(handle.clone(), app.state(), app.state(), 9, 24, 80, None).expect("start");
    // 2 つ目の画面は, 設定のシェルを使う
    assert!(start_pty(handle, app.state(), app.state(), 10, 24, 80, None).is_err());
    stop_pty(app.state(), app.state(), 9);
}

#[test]
fn test_shell_list_puts_powershell_after_cmd() {
    use crate::shell::MingwShell;
    let pwsh = ShellChoice {
        value: "C:\\pwsh.exe".to_string(),
        label: "PowerShell 7".to_string(),
    };
    let mingw = [MingwShell {
        name: "git-bash",
        bash: "C:\\Git\\bin\\bash.exe".into(),
        msystem: None,
    }];
    let values = |shells: Vec<ShellChoice>| -> Vec<String> {
        shells.into_iter().map(|shell| shell.value).collect()
    };
    assert_eq!(
        values(shell_list(true, &mingw, vec![pwsh.clone()])),
        ["cmd.exe", "C:\\pwsh.exe", "git-bash"]
    );
    // 管理者のウィンドウには, MinGW 系を出さない
    assert_eq!(
        values(admin_shells(true, vec![pwsh.clone()])),
        ["cmd.exe", "C:\\pwsh.exe"]
    );
    assert!(shell_list(false, &mingw, vec![pwsh.clone()]).is_empty());
    assert!(admin_shells(false, vec![pwsh]).is_empty());
}

#[test]
fn test_list_shells_is_empty_except_on_windows() {
    if !cfg!(windows) {
        assert!(list_shells().is_empty());
    } else {
        assert_eq!(list_shells()[0].value, "cmd.exe");
    }
}

#[cfg(unix)]
#[test]
fn test_start_pty_reports_a_log_that_cannot_be_written() {
    struct Broken;
    impl std::io::Write for Broken {
        fn write(&mut self, _: &[u8]) -> std::io::Result<usize> {
            Err(std::io::Error::other("disk full"))
        }
        fn flush(&mut self) -> std::io::Result<()> {
            Ok(())
        }
    }
    let app = tauri::test::mock_app();
    app.manage(PtyState::default());
    app.manage(LogState::default());
    app.manage(ConfigPath(None));
    app.state::<LogState>().start(
        10,
        crate::session_log::SessionLog::new(Box::new(Broken), false, None),
    );
    let (tx, rx) = std::sync::mpsc::channel();
    app.listen(EVENT_LOG_FAILED, move |event| {
        let _ = tx.send(event.payload().to_string());
    });
    let handle = app.handle().clone();
    start_pty(
        handle,
        app.state(),
        app.state(),
        10,
        24,
        80,
        Some("/bin/sh".to_string()),
    )
    .expect("start");
    write_pty(app.state(), 10, "echo x\n".to_string()).expect("write");
    let payload = rx
        .recv_timeout(Duration::from_secs(10))
        .expect("失敗のイベント");
    assert_eq!(payload, r#"{"id":10,"message":"disk full"}"#);
    assert!(std::io::Write::flush(&mut Broken).is_ok());
    stop_pty(app.state(), app.state(), 10);
}

#[test]
fn test_list_admin_shells_is_empty_except_on_windows() {
    if !cfg!(windows) {
        assert!(list_admin_shells().is_empty());
    } else {
        assert_eq!(list_admin_shells()[0].value, "cmd.exe");
    }
}
