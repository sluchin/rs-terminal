# rsterminal

Tauri v2 + Rust + React + TypeScript で構築する、クロスプラットフォーム対応のターミナルです。

## 技術構成

- **GUI / OS Bridge**: Tauri v2
- **Backend Logic**: Rust ([rs-pty](https://github.com/sluchin/rs-pty) で疑似端末を扱う)
- **IPC の型**: tauri-specta (Rust のコマンドから TypeScript の型を作る)
- **Frontend Framework**: React (TypeScript, Vite)
- **端末の表示**: [xterm.js](https://xtermjs.org/)
- **Logging**: loglevel (Frontend)、env_logger (Backend)

## 現在の機能

- タブを複数開ける。タブはドラッグして並べ替えられる。
- タブごとに、画面を左右か上下に分割できる (分割した画面も、さらに分割できる)。分割の境界をドラッグして、大きさを変えられる (ダブルクリックで半分ずつに戻る)。
- 画面ごとに、ログインシェル (環境変数 `SHELL`) を起動する。
- キー入力をシェルへ送り、シェルの出力を表示する。
- ウィンドウの大きさに、端末と疑似端末の大きさを合わせる。
- スクロールバック (さかのぼって見られる行数) を設定できる。
- 画面の中の文字列を検索できる。
- マウスで選んだ文字列を、コピーできる。クリップボードの文字列を、貼り付けられる。
- マウスで選んでボタンを放すと、選んだ文字列をコピーする (設定の `copyOnSelect` で切れる)。
- 右クリックで、クリップボードの文字列を貼り付ける (Tera Term と同じ)。マウスを使うアプリの中でも同じ。設定の `rightClickPaste` を `false` にすると貼り付けず、右ボタンはアプリに届く。
- Linux では、タイトルバーを出さず、タブの列の右端に最小化、最大化、閉じるのボタンを置く。列の空いた所のドラッグで移動し、ダブルクリックで最大化する。大きさは、ウィンドウの端のドラッグで変える。
- クリップボードの履歴 (新しい順に 50 件) から選んで貼り付けられる。`Mod+Shift+H` か「≡」メニューの「クリップボードの履歴」で別のウィンドウに開き、クリックか `Enter` で、開いた元のウィンドウの選んでいる画面に貼る。ウィンドウは、閉じるまで出したままになる。矢印か `Ctrl+P`、`Ctrl+N` で移る。移っていなければ、いちばん新しい項目を選ぶ。コピーした文字列と貼り付けた文字列が加わる。ほかのアプリでコピーした文字列は、ウィンドウに戻ったときと履歴を開いたときに加わる。履歴のウィンドウの入力欄に貼って「追加」(`Ctrl+Enter`) でも足せる。項目にチェックを付けて「選択を削除」(`Delete`) で、選んだものだけを消せる。「全履歴を消去」はすべて消す。「クリップボードを記録する」のチェックを外すと、記録しない (「追加」は使える。チェックは次の起動にも引き継ぐ)。履歴は全ウィンドウで共通で、`config.json` と同じディレクトリの `paste_history.json` に保存する (パスワードなどをコピーすると、そのまま残る。`savePasteHistory` を `false` にすると保存せず、残っているファイルも消す)。保存が有効なら、削除した内容と、記録を止めている間にコピーした内容は、再起動しても自動では戻らない (`savePasteHistory` が `false` のときは、再起動すると戻ることがある)。そのために、内容のハッシュを `paste_history.excluded` と `paste_history.seen` に保存する。ハッシュには端末ごとの乱数の鍵を使い、鍵はデータのディレクトリ (Linux は `~/.local/share/rsterminal/`) の `paste_history.key` に置く。鍵とハッシュの両方を読める人は、短いパスワードを総当たりで調べられる。書式が壊れた履歴のファイルは、`paste_history.json.bak` に残す。
- `http` と `https` のリンクは、`Ctrl`+クリック (macOS は `Cmd`+クリック) で開ける。リンクにマウスを乗せると、行き先の URL が出る。
- マウスを使うアプリ (Claude Code など) の中で文字列を選ぶときは、`Shift` を押しながらドラッグする。
- タブの名前は、シェルが端末に送るタイトルになる (分割しているときは、選んでいる画面のもの)。タイトルが無いときは「ターミナル」になる。長い名前は、タブの幅で省略して、全体はマウスを乗せると出る。
- タブを右クリックすると、メニュー (検索、コピー、貼り付け、すべて選択、選択解除、リセット、リセットしてクリア、タブをピン留め、タイトルを設定、他のタブを閉じる、タブを閉じる。割り当てたキーがあるものは、右に表示する) を開く。「タイトルを設定」で付けたタイトルは、シェルが送るタイトルより先に使う。空にすると、端末のタイトルに戻る。
- タブのメニューの画面の操作は、そのタブの選んでいる画面に行う。「すべて選択」は、スクロールバックを含む全ての文字を選び、`copyOnSelect` が `true` ならコピーもする。「リセット」は、文字を残して、化けた文字集合やマウスの通知などを元に戻す。「リセットしてクリア」は、画面とスクロールバックも消す。
- ピン留めしたタブは左端に並び、「×」の代わりに「📌」を出す。「他のタブを閉じる」でも閉じない。ピン留めは、アプリを終了すると外れる。
- 検索の入力欄に、「Aa」(大文字と小文字を区別する) と「.*」(正規表現) のボタンがある。
- タブ列の右端の「≡」を押すと、メニュー (新しいタブ、新しいウィンドウ、rsterminal について) を開く。「〜について」では、名前、バージョン、ライセンス、リポジトリを出す。macOS では、「〜について」を、アプリのメニュー (メニューバー) からも開ける。
- 「≡」のメニューの「ログを開始」で、選んでいる画面の出力を、ファイルへ記録する。保存の画面でファイルを選ぶと、そこから先の出力を書く。記録中は、メニューが「ログを停止」になる。シェルが終了したときも、記録は止まる。記録の書き方は、設定の `logAppend`、`logPlain`、`logTimestamp` で決める。
- 最初のウィンドウの大きさ、位置、最大化の状態は、終了するときに `window.json` (`config.json` と同じディレクトリ) へ保存し、次の起動で戻す。保存した位置が画面の外にあるときは、位置だけ戻さない。Linux の Wayland では、位置を扱えるよう、XWayland (X11) で動かす。
- 新しいウィンドウは、最初のウィンドウと同じ大きさで開く。ウィンドウごとに、タブと端末は別になる。
- シェルが終了したら (`exit` など)、その画面を閉じます。最後の 1 つの画面のシェルが終了したら、ウィンドウごと終了します。
- キーや × で、最後の画面やタブを閉じたときは、終了せず、新しいタブを開きます。

### キー操作 (既定)

| キー | 操作 |
| :--- | :--- |
| `Ctrl+Shift+T` | 新しいタブを開く |
| `Ctrl+Shift+W` | いまの画面を閉じる (タブの最後の画面なら、タブを閉じる) |
| `Ctrl+Shift+E` | いまの画面を左右に分ける |
| `Ctrl+Shift+O` | いまの画面を上下に分ける |
| `Ctrl+PageDown` / `Ctrl+PageUp` | 次のタブ / 前のタブ |
| `Ctrl+Shift+PageDown` / `Ctrl+Shift+PageUp` | タブを右へ / 左へ動かす |
| `Ctrl+Shift+F` | いまの画面で検索する (`Enter` で次、`Shift+Enter` で前、`Esc` で閉じる) |
| `Ctrl+Shift+C` | 選んだ文字列をコピーする |
| `Ctrl+Shift+V` | クリップボードの文字列を貼り付ける |
| `Ctrl+Shift+H` | クリップボードの履歴を開く |
| `Ctrl+Shift+A` | すべて選択 |

macOS では、`Ctrl` の代わりに `Cmd` でも操作できます。キーは、設定の `keybindings` で変えられます (下の「設定」)。

## 設定

設定は JSON のファイル `config.json` に書きます。ファイルが無くても動きます。書いていない項目は、既定値になります。

| OS | 場所 |
| :--- | :--- |
| Linux | `~/.config/rsterminal/config.json` |
| macOS | `~/Library/Application Support/rsterminal/config.json` |
| Windows | `%APPDATA%\rsterminal\config.json` |

```json
{
  "fontFamily": "JetBrains Mono, monospace",
  "fontSize": 15,
  "scrollback": 20000,
  "background": "#1e1e2e",
  "foreground": "#cdd6f4",
  "shell": "/bin/zsh",
  "shellArgs": ["-l"],
  "cwd": "~/work",
  "logPlain": true,
  "keybindings": {
    "newTab": "Ctrl+T",
    "closePane": "Ctrl+W"
  }
}
```

| 項目 | 内容 | 既定値 |
| :--- | :--- | :--- |
| `fontFamily` | 端末のフォント (CSS の `font-family` の書き方) | `Menlo, Consolas, 'DejaVu Sans Mono', monospace` |
| `fontSize` | 文字の大きさ (px)。6 から 72 に収める | `14` |
| `scrollback` | スクロールバックの行数。0 から 100000 に収める。画面ごとに、この行数ぶんのメモリを使う | `10000` |
| `background` | 背景の色 (CSS の色) | `#181a20` |
| `foreground` | 文字の色 (CSS の色) | `#e6e6e6` |
| `shell` | 起動するシェル。パスか、MinGW のシェルの名前 (下の「Windows で MinGW のシェルを使う」) | 環境変数 `SHELL` (Windows では `COMSPEC`) |
| `shellArgs` | シェルに渡す引数 | `[]` |
| `cwd` | シェルを起動するディレクトリ。先頭の `~` はホームディレクトリ | ホームディレクトリ |
| `logAppend` | ログの記録で、既にあるファイルの末尾に足す。`false` なら、中身を消して書く | `true` |
| `logPlain` | ログの記録で、色やカーソルの移動などの制御文字を取り除き、文字だけを書く。`false` なら、出力をそのまま書く | `true` |
| `logTimestamp` | ログの記録で、行の頭に、`[2026-12-14 09:30:00]` の形の時刻を付ける | `false` |
| `copyOnSelect` | マウスで選んだ文字列を、ボタンを放したときにコピーする | `true` |
| `rightClickPaste` | 端末の右クリックで貼り付ける | `true` |
| `savePasteHistory` | クリップボードの履歴を `paste_history.json` に保存する | `true` |
| `pasteHistoryDefaults` | クリップボードの履歴のウィンドウに、いつも出す定型の文字列 (例: `["git status"]`) | `[]` |
| `imeWorkaround` | IME で確定した文字が 2 回入力される不具合を避ける対応を使う | `true` |
| `checkForUpdates` | 起動のときと、その後は 1 時間ごとに、新しいリリースを GitHub に問い合わせ、あれば画面に知らせる (下の「更新」) | `true` |
| `keybindings` | キーの割り当て (下の表)。書いていない操作は、既定のまま | (下の表) |

### キーの割り当て

`keybindings` には、操作の名前と、キーを `+` でつないだ文字列を書きます。

| 操作の名前 | 内容 | 既定のキー |
| :--- | :--- | :--- |
| `newTab` | 新しいタブを開く | `Mod+Shift+T` |
| `closePane` | いまの画面を閉じる | `Mod+Shift+W` |
| `splitRow` | 左右に分ける | `Mod+Shift+E` |
| `splitColumn` | 上下に分ける | `Mod+Shift+O` |
| `nextTab` | 次のタブへ移る | `Mod+PageDown` |
| `prevTab` | 前のタブへ移る | `Mod+PageUp` |
| `moveTabNext` | タブを右へ動かす | `Mod+Shift+PageDown` |
| `moveTabPrev` | タブを左へ動かす | `Mod+Shift+PageUp` |
| `find` | いまの画面で検索する | `Mod+Shift+F` |
| `copy` | 選んだ文字列をコピーする | `Mod+Shift+C` |
| `paste` | クリップボードの文字列を貼り付ける | `Mod+Shift+V` |
| `pasteHistory` | クリップボードの履歴を開く | `Mod+Shift+H` |
| `selectAll` | すべて選択 | `Mod+Shift+A` |

- 修飾キーは `Mod` (Ctrl か Cmd のどちらか)、`Ctrl`、`Cmd` (`Meta` と `Super` も可)、`Alt` (`Option` も可)、`Shift` です。最後が、キーの名前です。
- キーの名前は、英字、数字、`F1` から `F12`、`PageUp`、`PageDown`、`Home`、`End`、`Tab`、`Enter`、`Space`、`Backspace`、`Delete`、`Insert`、`Up`、`Down`、`Left`、`Right` です。
- 文字を打つだけのキーを奪わないよう、`Shift` 以外の修飾キーが、1 つは要ります。
- 空の文字列 (`""`) にすると、その操作にキーを割り当てません。
- 解釈できない割り当てと、すでに別の操作に割り当てたキーは、外して、理由を画面の上に表示します。

- 設定ファイルを直して、ウィンドウに戻る (フォーカスする) と、読み直して反映します。
  - フォント、文字の大きさ、スクロールバック、配色、キーの割り当ては、開いている画面にも、すぐ反映します (動いているシェルは、そのままです)。
  - 読み直したときに読めなかったら、使っていた設定のまま、理由を表示します。
- シェルと引数と作業ディレクトリは、新しいタブや分割した画面を開くたびに読みます。

### タブごとにシェルを選ぶ (Windows)

Windows では、タブ (または `+`) を右クリックすると、メニューに、シェルを選ぶ項目が出ます。選んだシェルで、新しいタブを開きます。タブのメニューには、画面の操作とタブを閉じる項目も出ます。

- メニューには、`cmd.exe`、見つかった PowerShell (`Windows PowerShell`、`PowerShell 7`)、見つかった MinGW 系のシェル (`Git Bash`、`MSYS2`、`MSYS2 MinGW64`、`MSYS2 UCRT64`、`MinGW (MSYS 1.0)`) を出します。
- `cmd.exe` と PowerShell は、「管理者として ... を開く」も選べます。管理者のプログラムはこのウィンドウの中では動かせないので、確認の画面 (UAC) の後に、管理者の新しいウィンドウで開きます。
- 選んだシェルには、設定の `shellArgs` を渡しません (`bash` は、ログインシェルで起動します)。
- 新しいタブを、`+` やキーで開いたときは、設定の `shell` (無ければ `cmd.exe`) です。
- 分割した画面は、設定の `shell` で起動します。
- Windows 以外では、メニューを出しません。

### Windows で MinGW のシェルを使う

Windows に MSYS2、MinGW、Git for Windows が入っているときは、`shell` に次の名前を書くと、その `bash` を使えます。

| 名前 | シェル | 探す場所 |
| :--- | :--- | :--- |
| `msys2` | MSYS2 の `bash` (`MSYSTEM=MSYS`) | 環境変数 `MSYS2_ROOT`、`C:\msys64`、`C:\msys32` の `usr\bin\bash.exe` |
| `mingw64` | MSYS2 の MinGW64 環境 (`MSYSTEM=MINGW64`) | 上と同じ。`mingw64\bin` に `gcc.exe` か `make.exe` があるとき |
| `ucrt64` | MSYS2 の UCRT64 環境 (`MSYSTEM=UCRT64`) | 上と同じ。`ucrt64\bin` に `gcc.exe` か `make.exe` があるとき |
| `git-bash` | Git for Windows の `bash` | `Git\bin\bash.exe` (`ProgramFiles`、`ProgramFiles(x86)`、`%LOCALAPPDATA%\Programs` の下) |
| `mingw-msys` | 古い MinGW の MSYS 1.0 の `bash` | `C:\MinGW\msys\1.0\bin\bash.exe` |
| `mingw` | `mingw64`、`mingw-msys`、`git-bash` のうち、最初に見つかったもの | |

```json
{
  "shell": "mingw64"
}
```

- ログインシェル (`--login -i`) で起動します。`shellArgs` を書くと、それを使います。
- 環境変数 `CHERE_INVOKING=1` を設定するので、`cwd` で指定したディレクトリで始まります。
- 名前のシェルが見つからないときは、見つかったシェルの名前を、画面の上に表示します。
- 名前ではなく、`bash.exe` のパスを書いても、使えます (その場合は、引数と環境変数を足しません)。
- 名前を書かないときは、これまでどおり `COMSPEC` (`cmd.exe`) です。
- 起動時に、書式が正しくないときや、読めないときは、既定の設定で動き、理由を画面の上に表示します。

## ログ

ログは、標準エラー出力と、ログファイルの両方に出ます。

| OS | ログファイル |
| :--- | :--- |
| Linux | `~/.local/share/rsterminal/logs/rsterminal.log` |
| macOS | `~/Library/Application Support/rsterminal/logs/rsterminal.log` |
| Windows | `%LOCALAPPDATA%\rsterminal\logs\rsterminal.log` |

- 1 ファイルが 5 MB を超えると、世代を送ります (`rsterminal.log.1` から `.3` まで残します)。
- デバッグ版 (`npm run tauri:dev`) はデバッグ以上、リリース版は情報以上を出します。環境変数 `RUST_LOG` で、レベルを変えられます (例: `RUST_LOG=debug`)。
- 画面側 (フロントエンド) のログも、同じファイルに、`front/<機能名>` の場所で残ります。
- 端末の入出力の内容は、ログに書きません。ただし、IME の不具合を検出したときは、下の文字を記録します。

今後の予定は [TODO.md](TODO.md) を参照してください。

IME で確定した文字と、端末がシェルへ送った文字が食い違うと、警告を記録します。変換していないときに、前に確定した文字がもう一度送られた場合も同じです。警告には、確定した文字、送った文字、直前の IME のイベントが入ります。パスワードのように IME を通さずに入力した文字は、記録しません。

## インストール

[リリース](https://github.com/sluchin/rs-terminal/releases) から、OS に合うファイルをダウンロードします。

| OS | ファイル |
| :--- | :--- |
| Linux | `.deb`、`.rpm`、`.AppImage` |
| Windows | `_x64-setup.exe`、`.msi`、`_windows_x64_portable.zip` (インストール不要) |
| macOS | `.dmg` (Apple シリコンと Intel の両方) |

アプリは、署名と公証をしていません。そのため、初回の起動で、OS が警告を出します。次の手順で、起動できます。

- Windows: 「WindowsによってPCが保護されました」と出たら、「詳細情報」を押して、「実行」を押します。
- macOS: 「開発元を確認できません」と出たら、アプリを右クリックして、「開く」を選びます。それでも開けないときは、次のコマンドで、隔離の属性を外します。

  ```bash
  xattr -dr com.apple.quarantine /Applications/rsterminal.app
  ```

- Linux: 警告は出ません。`.AppImage` は、実行権限を付けます (`chmod +x rsterminal_*.AppImage`)。

### 更新

新しいリリースがあると、画面の上に知らせが出ます。「更新する」を押すと、アプリがダウンロードして署名を確かめ、すべてのウィンドウを閉じて終了するときに入れ替えます。動いているシェルは、終了するまでそのままです。

| 入れ方 | 入れ替えの動き |
| :--- | :--- |
| `.deb`、`.rpm` | 管理者のパスワードを聞く |
| `.AppImage`、macOS | ファイルを置き換える |
| Windows の `.exe`、`.msi` | インストーラーが動く |

- 入れ替えに失敗したときは、理由をログに残し、次の起動でまた知らせます。
- Windows のポータブル版には「更新する」が出ません。「リリースページを開く」から、新しいファイルをダウンロードします。
- 0.10.0 以前の版には「更新する」がありません。新しい版を一度だけ手で入れます。

## クイックスタート (開発)

詳細な環境構築手順は [docs/setup.md](docs/setup.md) を参照してください。

```bash
# 依存関係のインストール
npm install

# 開発起動
npm run tauri:dev
```

## ライセンス

[GPL-3.0-or-later](LICENSE)
