//! 端末の出力をファイルへ記録する (ログの記録) モジュール. Tauri に依存しない.
//!
//! 記録は, 疑似端末の ID ごとに開始と停止ができる. 出力は, そのまま (制御文字を含む), または, 制御文字を除いた文字だけ
//! (`plain`) で書く. 行の頭に, 時刻を付けることもできる.

use std::collections::HashMap;
use std::fs::{File, OpenOptions};
use std::io::Write;
use std::path::Path;
use std::sync::Mutex;

/// 行の頭に付ける時刻の文字列を作る関数.
pub type Clock = Box<dyn Fn() -> String + Send>;

/// [`PlainFilter`] の状態.
#[derive(Clone, Copy, PartialEq, Eq)]
enum FilterState {
    /// ふつうの文字.
    Text,
    /// ESC の直後.
    Escape,
    /// CSI (`ESC [`) の途中. 終わりの文字 (`@` から `~`) まで.
    Csi,
    /// OSC (`ESC ]`) の途中. BEL か `ESC \` まで.
    Osc,
    /// OSC の途中で ESC が来た直後 (`ESC \` の終わりを待つ).
    OscEscape,
    /// DCS, SOS, PM, APC (`ESC P` など) の途中. `ESC \` まで (BEL では終わらない).
    Control,
    /// 文字集合の指定 (`ESC (` など) の直後. 1 文字で終わる.
    Charset,
}

/// ESC の次の文字から, 状態を決めます.
fn after_escape(c: char) -> FilterState {
    match c {
        '\x1b' => FilterState::Escape,
        '[' => FilterState::Csi,
        ']' => FilterState::Osc,
        'P' | 'X' | '^' | '_' => FilterState::Control,
        '(' | ')' | '*' | '+' | '#' | '%' => FilterState::Charset,
        _ => FilterState::Text,
    }
}

/// 出力から, 制御文字とエスケープシーケンスを取り除くもの. 出力が途中で切れても, 状態を持ち越す.
pub struct PlainFilter {
    /// 今の状態.
    state: FilterState,
}

impl Default for PlainFilter {
    fn default() -> Self {
        Self {
            state: FilterState::Text,
        }
    }
}

impl PlainFilter {
    /// 文字列から, エスケープシーケンスと, 改行とタブ以外の制御文字を取り除きます.
    ///
    /// # Arguments
    ///
    /// * `text` - 端末の出力の一部.
    ///
    /// # Returns
    ///
    /// 取り除いた文字列. シーケンスが `text` の終わりで途切れたときは, 続きを次の呼び出しで読んで取り除く.
    pub fn feed(&mut self, text: &str) -> String {
        let mut out = String::with_capacity(text.len());
        for c in text.chars() {
            // CAN と SUB は, どのシーケンスも中断する
            if matches!(c, '\x18' | '\x1a') {
                self.state = FilterState::Text;
                continue;
            }
            self.state = match self.state {
                FilterState::Text => match c {
                    '\x1b' => FilterState::Escape,
                    '\n' | '\t' => {
                        out.push(c);
                        FilterState::Text
                    }
                    c if c.is_control() => FilterState::Text,
                    c => {
                        out.push(c);
                        FilterState::Text
                    }
                },
                FilterState::Escape => after_escape(c),
                FilterState::Csi if ('@'..='~').contains(&c) => FilterState::Text,
                FilterState::Csi => FilterState::Csi,
                FilterState::Osc => match c {
                    '\x07' => FilterState::Text,
                    '\x1b' => FilterState::OscEscape,
                    _ => FilterState::Osc,
                },
                FilterState::Control if c == '\x1b' => FilterState::OscEscape,
                FilterState::Control => FilterState::Control,
                FilterState::OscEscape if c == '\\' => FilterState::Text,
                // `ESC \` でなければ, ESC から新しいシーケンスが始まっている
                FilterState::OscEscape => after_escape(c),
                FilterState::Charset => FilterState::Text,
            };
        }
        out
    }
}

/// 行の頭に, 時刻を付けるもの. 出力が行の途中で切れても, 行の頭かどうかを持ち越す.
struct Stamper {
    /// 時刻の文字列を作る関数.
    clock: Clock,
    /// 次の文字が, 行の頭か.
    at_line_start: bool,
}

impl Stamper {
    /// 行の頭の文字の前に, 時刻を足します.
    ///
    /// # Arguments
    ///
    /// * `text` - 書く文字列.
    ///
    /// # Returns
    ///
    /// 時刻を足した文字列.
    fn apply(&mut self, text: &str) -> String {
        let mut out = String::with_capacity(text.len());
        for c in text.chars() {
            if self.at_line_start {
                out.push_str(&(self.clock)());
                self.at_line_start = false;
            }
            out.push(c);
            if c == '\n' {
                self.at_line_start = true;
            }
        }
        out
    }
}

/// 1 つの疑似端末の記録.
pub struct SessionLog {
    /// 書き出し先.
    writer: Box<dyn Write + Send>,
    /// 制御文字を取り除くとき.
    filter: Option<PlainFilter>,
    /// 行の頭に時刻を付けるとき.
    stamper: Option<Stamper>,
}

impl SessionLog {
    /// 記録を作ります.
    ///
    /// # Arguments
    ///
    /// * `writer` - 書き出し先.
    /// * `plain` - true なら, 制御文字を取り除く.
    /// * `clock` - 行の頭に付ける時刻を作る関数. [`None`] なら, 付けない.
    ///
    /// # Returns
    ///
    /// 新しい [`SessionLog`].
    pub fn new(writer: Box<dyn Write + Send>, plain: bool, clock: Option<Clock>) -> Self {
        Self {
            writer,
            filter: plain.then(PlainFilter::default),
            stamper: clock.map(|clock| Stamper {
                clock,
                at_line_start: true,
            }),
        }
    }

    /// 端末の出力を書きます.
    ///
    /// # Arguments
    ///
    /// * `text` - 端末の出力の一部.
    ///
    /// # Returns
    ///
    /// 成功した場合は [`Ok`]. 書けなかった場合は, そのエラー.
    pub fn write_output(&mut self, text: &str) -> std::io::Result<()> {
        let filtered = match &mut self.filter {
            Some(filter) => filter.feed(text),
            None => text.to_string(),
        };
        let stamped = match &mut self.stamper {
            Some(stamper) => stamper.apply(&filtered),
            None => filtered,
        };
        self.writer.write_all(stamped.as_bytes())?;
        self.writer.flush()
    }
}

/// ログのファイルを開きます.
///
/// # Arguments
///
/// * `path` - ファイルの場所. 無ければ作る.
/// * `append` - true なら, 末尾に足す. false なら, 中身を消して書く.
///
/// # Returns
///
/// 開いたファイル. 開けなかった場合は, 理由の文字列.
pub fn open_log_file(path: &Path, append: bool) -> Result<File, String> {
    let mut options = OpenOptions::new();
    options.create(true);
    if append {
        options.append(true);
    } else {
        options.write(true).truncate(true);
    }
    options
        .open(path)
        .map_err(|e| format!("Could not open the log file ({}): {e}", path.display()))
}

/// アプリが管理する, 疑似端末ごとの記録. 記録していない疑似端末は, 持たない.
#[derive(Default)]
pub struct LogState {
    /// 記録中の疑似端末.
    logs: Mutex<HashMap<u32, SessionLog>>,
}

impl LogState {
    /// 記録を始めます. 同じ ID を記録中なら, 置き換えます.
    ///
    /// # Arguments
    ///
    /// * `id` - 疑似端末の ID.
    /// * `log` - 新しい記録.
    pub fn start(&self, id: u32, log: SessionLog) {
        self.lock().insert(id, log);
    }

    /// 記録を止めます.
    ///
    /// # Arguments
    ///
    /// * `id` - 疑似端末の ID.
    ///
    /// # Returns
    ///
    /// 記録中だった場合は true.
    pub fn stop(&self, id: u32) -> bool {
        self.lock().remove(&id).is_some()
    }

    /// 記録中かを返します.
    ///
    /// # Arguments
    ///
    /// * `id` - 疑似端末の ID.
    ///
    /// # Returns
    ///
    /// 記録中なら true.
    pub fn is_active(&self, id: u32) -> bool {
        self.lock().contains_key(&id)
    }

    /// 端末の出力を, 記録中なら書きます. 書けなかったときは, 記録を止めます.
    ///
    /// # Arguments
    ///
    /// * `id` - 疑似端末の ID.
    /// * `text` - 端末の出力の一部.
    ///
    /// # Returns
    ///
    /// 書けずに記録を止めたときは, その理由.
    pub fn record(&self, id: u32, text: &str) -> Option<String> {
        let mut logs = self.lock();
        let e = logs.get_mut(&id)?.write_output(text).err()?;
        logs.remove(&id);
        log::warn!("Failed to write the log, stopping the recording: id={id}: {e}");
        Some(e.to_string())
    }

    /// 内部の錠を取ります. 他のスレッドが錠を持ったまま失敗していても, 中身をそのまま使います.
    fn lock(&self) -> std::sync::MutexGuard<'_, HashMap<u32, SessionLog>> {
        self.logs
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }
}

#[cfg(test)]
#[path = "../tests/unit/test_session_log.rs"]
mod tests;
