//! `session_log.rs` の単体テスト.

use super::*;
use std::io;
use std::sync::{Arc, Mutex};

/// 書いた内容を取り出せる書き出し先.
#[derive(Clone, Default)]
struct Sink(Arc<Mutex<Vec<u8>>>);

impl Write for Sink {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        self.0.lock().expect("lock").extend_from_slice(buf);
        Ok(buf.len())
    }
    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

impl Sink {
    fn text(&self) -> String {
        String::from_utf8(self.0.lock().expect("lock").clone()).expect("utf8")
    }
}

/// 必ず失敗する書き出し先.
struct Broken;

impl Write for Broken {
    fn write(&mut self, _: &[u8]) -> io::Result<usize> {
        Err(io::Error::other("disk full"))
    }
    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

fn fixed_clock() -> Clock {
    Box::new(|| "[T] ".to_string())
}

#[test]
fn test_plain_filter_removes_escape_sequences_and_control_characters() {
    let mut filter = PlainFilter::default();
    let input =
        "\x1b[1;32mgreen\x1b[0m\r\nA\tB\x08\x7f\x1b]0;title\x07done\x1b]2;t\x1b\\!\x1b(B?\x1bM.";
    assert_eq!(filter.feed(input), "green\nA\tBdone!?.");
}

#[test]
fn test_plain_filter_keeps_the_state_across_chunks() {
    let mut filter = PlainFilter::default();
    assert_eq!(filter.feed("a\x1b[3"), "a");
    assert_eq!(filter.feed("1mb\x1b]0;ti"), "b");
    assert_eq!(filter.feed("tle\x07c"), "c");
}

#[test]
fn test_plain_filter_keeps_japanese_text() {
    let mut filter = PlainFilter::default();
    assert_eq!(filter.feed("こんにちは\x1b[0m世界"), "こんにちは世界");
}

#[test]
fn test_write_output_raw_keeps_everything() {
    let sink = Sink::default();
    let mut log = SessionLog::new(Box::new(sink.clone()), false, None);
    log.write_output("\x1b[1mhi\x1b[0m\r\n").expect("write");
    assert_eq!(sink.text(), "\x1b[1mhi\x1b[0m\r\n");
}

#[test]
fn test_write_output_stamps_the_start_of_each_line_across_chunks() {
    let sink = Sink::default();
    let mut log = SessionLog::new(Box::new(sink.clone()), true, Some(fixed_clock()));
    log.write_output("one\ntw").expect("write");
    log.write_output("o\n").expect("write");
    assert_eq!(sink.text(), "[T] one\n[T] two\n");
}

#[test]
fn test_open_log_file_appends_or_truncates() {
    let dir = tempfile::tempdir().expect("tempdir");
    let path = dir.path().join("a.log");
    std::fs::write(&path, "old\n").expect("write");
    let mut file = open_log_file(&path, true).expect("append");
    file.write_all(b"new\n").expect("write");
    assert_eq!(std::fs::read_to_string(&path).expect("read"), "old\nnew\n");
    let mut file = open_log_file(&path, false).expect("truncate");
    file.write_all(b"x").expect("write");
    assert_eq!(std::fs::read_to_string(&path).expect("read"), "x");
}

#[test]
fn test_open_log_file_reports_a_missing_directory() {
    let dir = tempfile::tempdir().expect("tempdir");
    let error = open_log_file(&dir.path().join("none").join("a.log"), true).expect_err("error");
    assert!(error.contains("Could not open the log file"));
}

#[test]
fn test_log_state_records_only_while_active() {
    let state = LogState::default();
    let sink = Sink::default();
    state.record(1, "ignored");
    assert!(!state.is_active(1));
    state.start(1, SessionLog::new(Box::new(sink.clone()), false, None));
    assert!(state.is_active(1));
    state.record(1, "a");
    state.record(2, "other");
    assert!(state.stop(1));
    assert!(!state.stop(1));
    state.record(1, "b");
    assert_eq!(sink.text(), "a");
}

#[test]
fn test_log_state_stops_the_log_when_writing_fails() {
    let state = LogState::default();
    state.start(3, SessionLog::new(Box::new(Broken), false, None));
    assert!(state.record(3, "x").is_some());
    assert!(!state.is_active(3));
}

#[test]
fn test_plain_filter_removes_control_strings() {
    let mut filter = PlainFilter::default();
    assert_eq!(filter.feed("a\x1bPq#0;2;0\x07~~"), "a");
    // 途中で切れても, 続きも取り除く
    assert_eq!(filter.feed("~\x1b\\b\x1bXsos\x1b\\"), "b");
    assert_eq!(filter.feed("\x1b^pm\x1b\\\x1b_apc\x1b\\c"), "c");
}

#[test]
fn test_plain_filter_is_interrupted_by_can_sub_and_a_new_escape() {
    let mut filter = PlainFilter::default();
    assert_eq!(filter.feed("\x1b_junk\x18a\x1b]t\x1ab"), "ab");
    // ST でない ESC は, 次のシーケンスの始まり
    assert_eq!(filter.feed("\x1b_bin\x1b[0mc"), "c");
    // tmux の passthrough は, 中身を漏らさない
    assert_eq!(filter.feed("\x1bPtmux;\x1b\x1b]0;title\x07\x1b\\d"), "d");
}
