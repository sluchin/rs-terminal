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

- ウィンドウに端末を 1 つ表示して、ログインシェル (環境変数 `SHELL`) を起動する。
- キー入力をシェルへ送り、シェルの出力を表示する。
- ウィンドウの大きさに、端末と疑似端末の大きさを合わせる。
- シェルが終了したら、その旨を表示する。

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
