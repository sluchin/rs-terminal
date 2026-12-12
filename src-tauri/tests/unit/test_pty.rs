//! `pty.rs` の単体テスト.

use super::*;

/// プログラムと引数から, 環境変数を足さないシェルを作ります.
fn shell(program: &str, args: &[&str]) -> Shell {
    Shell {
        program: program.to_string(),
        args: args.iter().map(|arg| (*arg).to_string()).collect(),
        env: Vec::new(),
    }
}
use std::sync::mpsc;
use std::time::Duration;

/// 出力と終了を, チャネルで受け取れる疑似端末を起動します.
fn spawn_collecting(
    program: &str,
    args: &[&str],
) -> (PtySession, mpsc::Receiver<String>, mpsc::Receiver<()>) {
    let (out_tx, out_rx) = mpsc::channel();
    let (exit_tx, exit_rx) = mpsc::channel();
    let session = PtySession::spawn(
        &shell(program, args),
        None,
        24,
        80,
        move |text| {
            let _ = out_tx.send(text);
        },
        move || {
            let _ = exit_tx.send(());
        },
    )
    .expect("spawn");
    (session, out_rx, exit_rx)
}

/// `needle` を含むまで出力を集めます. 時間内に現れなければ, それまでの出力で失敗します.
fn wait_for(rx: &mpsc::Receiver<String>, needle: &str) -> String {
    let mut all = String::new();
    while !all.contains(needle) {
        match rx.recv_timeout(Duration::from_secs(10)) {
            Ok(text) => all.push_str(&text),
            Err(_) => panic!("{needle:?} が出力に現れない: {all:?}"),
        }
    }
    all
}

#[test]
fn test_default_shell_returns_a_program() {
    assert!(!default_shell().is_empty());
}

#[test]
fn test_shell_from_prefers_a_non_empty_value() {
    assert_eq!(shell_from(Some("/bin/zsh".into()), false), "/bin/zsh");
}

#[test]
fn test_shell_from_falls_back_per_os() {
    assert_eq!(shell_from(None, false), "/bin/sh");
    assert_eq!(shell_from(Some(String::new()), false), "/bin/sh");
    assert_eq!(shell_from(None, true), "cmd.exe");
}

#[test]
fn test_decode_utf8_complete_text() {
    let mut pending = Vec::new();
    assert_eq!(decode_utf8(&mut pending, "héllo".as_bytes()), "héllo");
    assert!(pending.is_empty());
}

#[test]
fn test_decode_utf8_keeps_a_split_character_until_the_rest_arrives() {
    let bytes = "あ".as_bytes();
    let mut pending = Vec::new();
    assert_eq!(decode_utf8(&mut pending, &bytes[..1]), "");
    assert_eq!(pending, &bytes[..1]);
    assert_eq!(decode_utf8(&mut pending, &bytes[1..]), "あ");
    assert!(pending.is_empty());
}

#[test]
fn test_decode_utf8_replaces_invalid_bytes() {
    let mut pending = Vec::new();
    assert_eq!(decode_utf8(&mut pending, b"a\xffb"), "a\u{FFFD}b");
    assert!(pending.is_empty());
}

#[cfg(unix)]
#[test]
fn test_spawn_reports_output_and_exit() {
    let (_session, out_rx, exit_rx) = spawn_collecting("/bin/sh", &["-c", "printf hello"]);
    wait_for(&out_rx, "hello");
    exit_rx
        .recv_timeout(Duration::from_secs(10))
        .expect("終了が通知される");
}

#[cfg(unix)]
#[test]
fn test_spawn_starts_in_the_given_directory() {
    let dir = std::env::temp_dir().canonicalize().expect("temp dir");
    let (out_tx, out_rx) = mpsc::channel();
    let _session = PtySession::spawn(
        &shell("/bin/sh", &["-c", "pwd"]),
        Some(&dir),
        24,
        80,
        move |text| {
            let _ = out_tx.send(text);
        },
        || {},
    )
    .expect("spawn");
    wait_for(&out_rx, dir.to_str().expect("utf-8 path"));
}

#[cfg(unix)]
#[test]
fn test_spawn_unknown_program_fails() {
    let result = PtySession::spawn(
        &shell("/nonexistent/rsterminal-test", &[]),
        None,
        24,
        80,
        |_| {},
        || {},
    );
    assert!(result.is_err());
}

#[cfg(unix)]
#[test]
fn test_write_resize_and_kill() {
    let (mut session, out_rx, exit_rx) = spawn_collecting("/bin/cat", &[]);
    session.write("ping\n").expect("write");
    wait_for(&out_rx, "ping");
    session.resize(40, 100).expect("resize");
    session.kill();
    exit_rx
        .recv_timeout(Duration::from_secs(10))
        .expect("kill のあとに終了が通知される");
    // 終了済みのプロセスへの kill も、失敗にしない
    session.kill();
}

#[test]
fn test_state_without_a_session() {
    let state = PtyState::default();
    assert!(state.write(1, "x").is_err());
    assert!(state.resize(1, 24, 80).is_err());
    state.stop(1);
}

#[cfg(unix)]
#[test]
fn test_state_replace_stops_the_session_with_the_same_id() {
    let state = PtyState::default();
    let (first, _out1, exit1) = spawn_collecting("/bin/cat", &[]);
    state.replace(1, first);
    let (second, out2, _exit2) = spawn_collecting("/bin/cat", &[]);
    state.replace(1, second);
    // 置き換えられた最初の疑似端末は終了する
    exit1
        .recv_timeout(Duration::from_secs(10))
        .expect("置き換えで終了する");
    state.write(1, "pong\n").expect("write");
    wait_for(&out2, "pong");
    state.resize(1, 30, 90).expect("resize");
    state.stop(1);
    assert!(state.write(1, "x").is_err());
}

#[cfg(unix)]
#[test]
fn test_state_keeps_sessions_apart_by_id() {
    let state = PtyState::default();
    let (a, out_a, _exit_a) = spawn_collecting("/bin/cat", &[]);
    let (b, out_b, exit_b) = spawn_collecting("/bin/cat", &[]);
    state.replace(1, a);
    state.replace(2, b);
    state.write(1, "to-a\n").expect("write a");
    state.write(2, "to-b\n").expect("write b");
    assert!(wait_for(&out_a, "to-a").contains("to-a"));
    assert!(!wait_for(&out_b, "to-b").contains("to-a"));
    // 片方を止めても, もう片方は動き続ける
    state.stop(2);
    exit_b
        .recv_timeout(Duration::from_secs(10))
        .expect("終了が通知される");
    state.write(1, "again\n").expect("write a again");
    wait_for(&out_a, "again");
    state.stop(1);
}

#[cfg(unix)]
#[test]
fn test_spawn_passes_the_extra_environment() {
    let (out_tx, out_rx) = mpsc::channel();
    let mut with_env = shell("/bin/sh", &["-c", "echo $RSTERMINAL_TEST"]);
    with_env.env = vec![("RSTERMINAL_TEST".to_string(), "from-env".to_string())];
    let _session = PtySession::spawn(
        &with_env,
        None,
        24,
        80,
        move |text| {
            let _ = out_tx.send(text);
        },
        || {},
    )
    .expect("spawn");
    wait_for(&out_rx, "from-env");
}
