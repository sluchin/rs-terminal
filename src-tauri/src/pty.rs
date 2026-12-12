//! 疑似端末 (PTY) を起動して, 入出力とサイズ変更を扱うモジュール.
//!
//! Tauri のランタイムに依存しない (出力は, 呼び出し側が渡す関数で受け取る).

use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::thread;

use portable_pty::{native_pty_system, ChildKiller, CommandBuilder, MasterPty, PtySize};

use crate::shell::Shell;

/// 1 回の読み取りで受け取る最大のバイト数.
const READ_BUFFER_BYTES: usize = 4096;

/// 起動するシェルの既定値を返します.
///
/// 環境変数 `SHELL` (Windows では `COMSPEC`) があればその値, 無ければ `/bin/sh` (Windows では `cmd.exe`).
///
/// # Returns
///
/// シェルの実行ファイルのパス.
pub fn default_shell() -> String {
    let name = if cfg!(windows) { "COMSPEC" } else { "SHELL" };
    shell_from(std::env::var(name).ok(), cfg!(windows))
}

/// 環境変数の値から, シェルを決めます.
///
/// # Arguments
///
/// * `value` - 環境変数の値. 未設定なら [`None`].
/// * `windows` - Windows かどうか.
///
/// # Returns
///
/// 値が空でなければその値. 未設定か空なら, OS の既定のシェル.
fn shell_from(value: Option<String>, windows: bool) -> String {
    match value {
        Some(shell) if !shell.is_empty() => shell,
        _ if windows => "cmd.exe".to_string(),
        _ => "/bin/sh".to_string(),
    }
}

/// 読み取ったバイト列を, UTF-8 の文字列にします.
///
/// 読み取りの区切りで, 1 文字の途中で切れたバイト列は `pending` に残し, 次の呼び出しで続きと結合します.
/// 不正なバイト列は U+FFFD に置き換えます.
///
/// # Arguments
///
/// * `pending` - 前回までに残った, 文字の途中のバイト列. 今回の残りで更新される.
/// * `chunk` - 今回読み取ったバイト列.
///
/// # Returns
///
/// 完全な文字になった部分の文字列.
pub fn decode_utf8(pending: &mut Vec<u8>, chunk: &[u8]) -> String {
    pending.extend_from_slice(chunk);
    let mut out = String::new();
    loop {
        match std::str::from_utf8(pending) {
            Ok(text) => {
                out.push_str(text);
                pending.clear();
                return out;
            }
            Err(error) => {
                let valid = error.valid_up_to();
                out.push_str(std::str::from_utf8(&pending[..valid]).unwrap_or_default());
                match error.error_len() {
                    Some(invalid) => {
                        out.push(char::REPLACEMENT_CHARACTER);
                        pending.drain(..valid + invalid);
                    }
                    None => {
                        pending.drain(..valid);
                        return out;
                    }
                }
            }
        }
    }
}

/// 終了の知らせを, まだ出していなければ, 出します (2 つのスレッドから呼ばれても, 1 回だけ).
///
/// # Arguments
///
/// * `on_exit` - 終了を受け取る関数 (出したあとは, 空になる).
fn notify_exit<E: FnOnce()>(on_exit: &Mutex<Option<E>>) {
    let callback = on_exit.lock().ok().and_then(|mut slot| slot.take());
    if let Some(callback) = callback {
        callback();
    }
}

/// 起動した 1 つの疑似端末 (と, その中で動くプロセス).
pub struct PtySession {
    /// 疑似端末の本体側. サイズ変更に使う.
    master: Box<dyn MasterPty + Send>,
    /// 疑似端末への書き込み側.
    writer: Box<dyn Write + Send>,
    /// 疑似端末の中で動くプロセスを終了させるもの (プロセスの終了の待ち受けは, 別のスレッドが持つ).
    killer: Box<dyn ChildKiller + Send + Sync>,
}

impl PtySession {
    /// 疑似端末を作って, プログラムを起動します.
    ///
    /// 出力は別のスレッドで読み取り, `on_output` に文字列で渡します. プログラムが終了して読み取りが終わったら, `on_exit` を 1 回呼びます.
    ///
    /// # Arguments
    ///
    /// * `shell` - 起動するプログラムと, 引数と, 追加する環境変数.
    /// * `cwd` - プログラムを起動するディレクトリ. [`None`] なら, 引き継ぐ.
    /// * `rows` - 行数.
    /// * `cols` - 桁数.
    /// * `on_output` - 出力を受け取る関数.
    /// * `on_exit` - 終了を受け取る関数.
    ///
    /// # Returns
    ///
    /// 成功した場合は起動した [`PtySession`]. 疑似端末の作成かプログラムの起動に失敗した場合は, 理由の文字列.
    pub fn spawn<O, E>(
        shell: &Shell,
        cwd: Option<&Path>,
        rows: u16,
        cols: u16,
        on_output: O,
        on_exit: E,
    ) -> Result<Self, String>
    where
        O: Fn(String) + Send + 'static,
        E: FnOnce() + Send + 'static,
    {
        let pair = native_pty_system()
            .openpty(PtySize {
                rows,
                cols,
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(|e| format!("疑似端末を作れない: {e}"))?;
        let program = &shell.program;
        let mut command = CommandBuilder::new(program);
        command.args(&shell.args);
        command.env("TERM", "xterm-256color");
        for (name, value) in &shell.env {
            command.env(name, value);
        }
        if let Some(cwd) = cwd {
            command.cwd(cwd);
        }
        let mut child = pair
            .slave
            .spawn_command(command)
            .map_err(|e| format!("プログラムを起動できない ({program}): {e}"))?;
        let killer = child.clone_killer();
        // 子プロセスの側の端末を手元で閉じないと, 子の終了を, 読み取りが検知できない
        drop(pair.slave);
        let mut reader = pair
            .master
            .try_clone_reader()
            .map_err(|e| format!("出力を読めない: {e}"))?;
        let writer = pair
            .master
            .take_writer()
            .map_err(|e| format!("入力を書けない: {e}"))?;
        // 終了の知らせは, 読み取りの終わりと, プロセスの終了の, 早いほうで 1 回だけ出す.
        // Windows (ConPTY) は, プロセスが終わっても, 疑似端末を閉じるまで読み取りが終わらないので, プロセスの終了も待つ.
        let on_exit = Arc::new(Mutex::new(Some(on_exit)));
        let exit_after_wait = Arc::clone(&on_exit);
        thread::spawn(move || {
            // 待てなかったとき (失敗) も, プロセスはもう扱えないので, 終了として知らせる.
            let _ = child.wait();
            notify_exit(&exit_after_wait);
        });
        thread::spawn(move || {
            let mut buffer = [0u8; READ_BUFFER_BYTES];
            let mut pending = Vec::new();
            // 読み取りの失敗 (子プロセスの終了を含む) は, 出力の終わりとして扱う
            while let Ok(read) = reader.read(&mut buffer) {
                if read == 0 {
                    break;
                }
                let text = decode_utf8(&mut pending, &buffer[..read]);
                if !text.is_empty() {
                    on_output(text);
                }
            }
            notify_exit(&on_exit);
        });
        Ok(Self {
            master: pair.master,
            writer,
            killer,
        })
    }

    /// 疑似端末に文字列を書き込みます (キー入力の送信).
    ///
    /// # Arguments
    ///
    /// * `data` - 書き込む文字列.
    ///
    /// # Returns
    ///
    /// 成功した場合は [`Ok`]. 書き込みに失敗した場合は, 理由の文字列.
    pub fn write(&mut self, data: &str) -> Result<(), String> {
        self.writer
            .write_all(data.as_bytes())
            .and_then(|()| self.writer.flush())
            .map_err(|e| format!("入力を書けない: {e}"))
    }

    /// 疑似端末の大きさを変えます.
    ///
    /// # Arguments
    ///
    /// * `rows` - 行数.
    /// * `cols` - 桁数.
    ///
    /// # Returns
    ///
    /// 成功した場合は [`Ok`]. 失敗した場合は, 理由の文字列.
    pub fn resize(&self, rows: u16, cols: u16) -> Result<(), String> {
        self.master
            .resize(PtySize {
                rows,
                cols,
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(|e| format!("大きさを変えられない: {e}"))
    }

    /// 疑似端末の中のプロセスを終了します. すでに終了していても, エラーにしません.
    pub fn kill(&mut self) {
        // 終了済みのプロセスへの kill は失敗するが, 目的 (終わっていること) は満たされている
        if let Err(e) = self.killer.kill() {
            log::debug!("kill failed (already exited?): {e}");
        }
    }
}

/// アプリが管理する疑似端末. ID (フロントエンドが決める) ごとに 1 つ持つ.
#[derive(Default)]
pub struct PtyState {
    /// 起動中の疑似端末.
    sessions: Mutex<HashMap<u32, PtySession>>,
}

impl PtyState {
    /// 疑似端末を登録します. 同じ ID の疑似端末があれば, 終了させて置き換えます.
    ///
    /// # Arguments
    ///
    /// * `id` - 疑似端末の ID.
    /// * `session` - 新しい疑似端末.
    pub fn replace(&self, id: u32, session: PtySession) {
        if let Some(mut old) = self.lock().insert(id, session) {
            old.kill();
        }
    }

    /// 指定した疑似端末に文字列を書き込みます.
    ///
    /// # Arguments
    ///
    /// * `id` - 疑似端末の ID.
    /// * `data` - 書き込む文字列.
    ///
    /// # Returns
    ///
    /// 成功した場合は [`Ok`]. 疑似端末が無いか, 書き込みに失敗した場合は, 理由の文字列.
    pub fn write(&self, id: u32, data: &str) -> Result<(), String> {
        self.lock()
            .get_mut(&id)
            .ok_or_else(|| format!("疑似端末が起動していない: {id}"))?
            .write(data)
    }

    /// 指定した疑似端末の大きさを変えます.
    ///
    /// # Arguments
    ///
    /// * `id` - 疑似端末の ID.
    /// * `rows` - 行数.
    /// * `cols` - 桁数.
    ///
    /// # Returns
    ///
    /// 成功した場合は [`Ok`]. 疑似端末が無いか, 失敗した場合は, 理由の文字列.
    pub fn resize(&self, id: u32, rows: u16, cols: u16) -> Result<(), String> {
        self.lock()
            .get(&id)
            .ok_or_else(|| format!("疑似端末が起動していない: {id}"))?
            .resize(rows, cols)
    }

    /// 指定した疑似端末を終了して, 手放します. 無ければ何もしません.
    ///
    /// # Arguments
    ///
    /// * `id` - 疑似端末の ID.
    pub fn stop(&self, id: u32) {
        if let Some(mut session) = self.lock().remove(&id) {
            session.kill();
        }
    }

    /// 内部の錠を取ります. 他のスレッドが錠を持ったまま失敗していても, 中身をそのまま使います.
    fn lock(&self) -> std::sync::MutexGuard<'_, HashMap<u32, PtySession>> {
        self.sessions
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }
}

#[cfg(test)]
#[path = "../tests/unit/test_pty.rs"]
mod tests;
