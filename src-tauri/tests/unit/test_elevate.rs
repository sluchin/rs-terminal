//! `elevate.rs` の単体テスト.

use super::*;

#[test]
fn test_command_line_quotes_the_arguments_for_windows() {
    assert_eq!(command_line(&["--shell", "cmd.exe"]), "--shell cmd.exe");
    // 空白を含むパスと, 空の引数は囲む
    assert_eq!(
        command_line(&[r"C:\Program Files\PowerShell\7\pwsh.exe", ""]),
        r#""C:\Program Files\PowerShell\7\pwsh.exe" """#
    );
    // 囲まないときの `\` は, そのまま
    assert_eq!(command_line(&[r"C:\a\"]), r"C:\a\");
    // `"` の前と, 閉じる `"` の前の `\` は 2 倍にする
    assert_eq!(command_line(&[r#"a\"b"#]), r#""a\\\"b""#);
    assert_eq!(command_line(&[r"a b\"]), r#""a b\\""#);
}

#[test]
fn test_initial_shell_is_used_only_by_the_first_terminal() {
    let args = ["app", "--shell", "pwsh.exe"].map(String::from);
    let initial = InitialShell::from_args(args);
    assert_eq!(initial.take(3).as_deref(), Some("pwsh.exe"));
    // 同じ画面を作り直したときは, 同じシェル
    assert_eq!(initial.take(3).as_deref(), Some("pwsh.exe"));
    assert_eq!(initial.take(4), None);
}

#[test]
fn test_initial_shell_is_absent_without_the_argument() {
    assert_eq!(InitialShell::from_args(["app".to_string()]).take(1), None);
    // シェルが続かないときも, 無し
    let args = ["app", "--shell"].map(String::from);
    assert_eq!(InitialShell::from_args(args).take(1), None);
    assert_eq!(InitialShell::default().take(1), None);
}

#[test]
fn test_elevated_process_keeps_its_webview_data_apart() {
    let local = Path::new("data");
    let args = ["app", "--shell", "cmd.exe"].map(String::from);
    let initial = InitialShell::from_args(args);
    assert_eq!(
        initial.webview_data_directory(local),
        Some(local.join("elevated"))
    );
    assert_eq!(InitialShell::default().webview_data_directory(local), None);
}
