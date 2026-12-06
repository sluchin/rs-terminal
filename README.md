# rsterminal

Tauri v2 + Rust + React + TypeScript で構築する、クロスプラットフォーム対応のターミナルです。

## 技術構成

- **GUI / OS Bridge**: Tauri v2
- **Backend Logic**: Rust ([portable-pty](https://crates.io/crates/portable-pty) で疑似端末を扱う)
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
- シェルが終了したら、その画面を閉じる。最後の画面が閉じたら、新しいタブを開く。

### キー操作

| キー | 操作 |
| :--- | :--- |
| `Ctrl+Shift+T` | 新しいタブを開く |
| `Ctrl+Shift+W` | いまの画面を閉じる (タブの最後の画面なら、タブを閉じる) |
| `Ctrl+Shift+E` | いまの画面を左右に分ける |
| `Ctrl+Shift+O` | いまの画面を上下に分ける |
| `Ctrl+PageDown` / `Ctrl+PageUp` | 次のタブ / 前のタブ |
| `Ctrl+Shift+PageDown` / `Ctrl+Shift+PageUp` | タブを右へ / 左へ動かす |

macOS では、`Ctrl` の代わりに `Cmd` でも操作できます。

今後の予定は [TODO.md](TODO.md) を参照してください。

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
