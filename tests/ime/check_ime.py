#!/usr/bin/env python3
"""IME の二重入力を, 本物のアプリと Mozc で確かめる (Linux のみ).

仮想ディスプレイで rsterminal を起動し, xdotool でキーを打って, シェルに届いた文字を調べる.
対応 (imeWorkaround) を切った場合と, 入れた場合の 2 回を実行する.
利用者の設定や, 動いている ibus には触れない (一時的な HOME と, 専用の D-Bus セッションを使う).

終了コード: 0 = 対応を入れれば正しく入力できる, 1 = 対応を入れても誤る, 2 = 確かめられなかった.
"""

import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
APP = ROOT / "src-tauri" / "target" / "debug" / "rsterminal"
ENGLISH = "xkb:us::eng"
TOOLS = ["xvfb-run", "dbus-run-session", "xdotool", "ibus-daemon", "ibus"]

# 名前, 切り替える前に英語入力で打つキー, 日本語入力で打つキー, 届くはずの文字.
SCENARIOS = [
    (
        "英語のあとの最初の確定",
        ["s", "c", "r", "e", "e", "n", "space", "s", "h", "o", "t"],
        ["w", "o", "Return"],
        "screen shotを",
    ),
    ("空白のあとの確定", ["a", "space"], ["w", "o", "Return"], "a を"),
    ("続けて確定", [], ["w", "o", "Return", "period", "Return"], "を。"),
]


class Unable(Exception):
    """確かめるための準備ができない."""


def run(*args):
    return subprocess.run(args, check=True, capture_output=True, text=True).stdout


def keys(names):
    if names:
        run("xdotool", "key", "--delay", "80", *names)
        time.sleep(1)


def use_engine(name):
    # ibus engine は, 切り替えに成功しても 1 で終わることがあるので, 切り替わったかを読んで確かめる.
    subprocess.run(["ibus", "engine", name], capture_output=True, check=False)
    time.sleep(1.5)
    current = run("ibus", "engine").strip()
    if current != name:
        raise Unable(f"入力のエンジンを {name} に切り替えられません (いまは {current})")


def japanese_engine():
    """日本語入力のエンジン. 直接ひらがなで始まる mozc-on を優先する."""
    listed = run("ibus", "list-engine")
    for name in ("mozc-on", "mozc-jp"):
        if f"{name} " in listed:
            return name
    raise Unable("Mozc のエンジンがありません (ibus-mozc を入れてください)")


def session(workdir, workaround):
    """アプリを起動して, 場面ごとに届いた文字を返す."""
    received = workdir / "received.txt"
    received.write_bytes(b"")
    shell = workdir / "shell.sh"
    # 届いた文字を, そのままファイルに書くシェル.
    shell.write_text(f"#!/bin/sh\nstty raw -echo\nexec cat >> '{received}'\n")
    shell.chmod(0o755)
    config = Path(os.environ["XDG_CONFIG_HOME"]) / "rsterminal" / "config.json"
    config.parent.mkdir(parents=True, exist_ok=True)
    config.write_text(json.dumps({"shell": str(shell), "imeWorkaround": workaround, "checkForUpdates": False}))

    results = []
    offset = 0
    for name, before, typed, expected in SCENARIOS:
        # 不具合は起動や切り替えの直後に起きるので, 場面ごとにアプリを開き直す.
        use_engine(ENGLISH)
        app = subprocess.Popen([str(APP)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            time.sleep(8)
            if app.poll() is not None:
                raise Unable("アプリが起動できません")
            run("xdotool", "mousemove", "300", "300", "click", "1")
            time.sleep(1)
            keys(before)
            engine = japanese_engine()
            use_engine(engine)
            if engine == "mozc-jp":
                keys(["Zenkaku_Hankaku"])
            keys(typed)
            time.sleep(1)
            data = received.read_bytes()
            got = data[offset:].decode(errors="replace").replace("\r", "")
            offset = len(data)
            results.append((name, expected, got))
        finally:
            app.kill()
            app.wait()
    return results


def inside(workdir):
    """仮想ディスプレイと専用の D-Bus の中で実行する."""
    run("ibus-daemon", "--daemonize", "--replace", "--xim")
    time.sleep(3)
    try:
        report = {}
        for workaround in (False, True):
            print(f"\n== imeWorkaround = {str(workaround).lower()}", flush=True)
            report[workaround] = session(workdir, workaround)
            for name, expected, got in report[workaround]:
                mark = "OK" if got == expected else "NG"
                print(f"  {mark}  {name}: 期待 {expected!r}, 結果 {got!r}", flush=True)
    finally:
        subprocess.run(["ibus", "exit"], capture_output=True, check=False)

    if any(got != expected for _, expected, got in report[True]):
        print("\n判定: 対応を入れても, 正しく入力できません.")
        return 1
    if all(got == expected for _, expected, got in report[False]):
        print("\n判定: 対応を切っても正しく入力できます. 対応は外せます.")
    else:
        print("\n判定: 対応は, まだ必要です.")
    return 0


def outside():
    missing = [tool for tool in TOOLS if shutil.which(tool) is None]
    if missing:
        raise Unable(f"次のコマンドがありません: {', '.join(missing)}")
    if not APP.exists():
        raise Unable(f"{APP} がありません (npm run test:ime で実行してください)")
    with tempfile.TemporaryDirectory(prefix="rsterminal-ime-") as temporary:
        workdir = Path(temporary)
        env = dict(os.environ)
        for variable in ("WAYLAND_DISPLAY", "IBUS_ADDRESS", "DBUS_SESSION_BUS_ADDRESS"):
            env.pop(variable, None)
        for variable, directory in (
            ("HOME", "home"),
            ("XDG_CONFIG_HOME", "config"),
            ("XDG_DATA_HOME", "data"),
            ("XDG_CACHE_HOME", "cache"),
            ("XDG_RUNTIME_DIR", "runtime"),
        ):
            path = workdir / directory
            path.mkdir(mode=0o700)
            env[variable] = str(path)
        env.update(GDK_BACKEND="x11", GTK_IM_MODULE="ibus", XMODIFIERS="@im=ibus")
        command = ["xvfb-run", "-a", "dbus-run-session", "--"]
        command += [sys.executable, str(Path(__file__).resolve()), "--inside", str(workdir)]
        return subprocess.run(command, env=env, check=False).returncode


def main():
    try:
        if sys.argv[1:2] == ["--inside"]:
            return inside(Path(sys.argv[2]))
        return outside()
    except Unable as e:
        print(f"確かめられません: {e}", file=sys.stderr)
    except subprocess.CalledProcessError as e:
        print(f"確かめられません: {e} {e.stderr or ''}", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
