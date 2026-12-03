"""Small helpers for poking a BUSY Bar over USB (10.0.4.20) while testing the Clicks app. Python 3, stdlib only.

    python -I tools/bar.py install <file.tgz>
    python -I tools/bar.py launch | quit | list
    python -I tools/bar.py click [n] [delay_s]      # n short presses of OK
    python -I tools/bar.py screen                   # the front display as text, 72x16
    python -I tools/bar.py watch <seconds> [fps]    # screens in a row
"""
import base64
import json
import sys
import time
import urllib.error
import urllib.request

BASE = "http://10.0.4.20"
APP = "app.imaginevagon333.clicks"


def call(method, path, body=None, ctype=None):
    req = urllib.request.Request(BASE + path, data=body, method=method, headers={"User-Agent": "curl/8.4.0"})
    if ctype:
        req.add_header("Content-Type", ctype)
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


def screen():
    st, data = call("GET", "/api/screen?display=0")
    raw = base64.b64decode(data.strip().strip(b'"'))
    bpp = len(raw) // (72 * 16)
    rows = []
    for y in range(16):
        row = []
        for x in range(72):
            o = (y * 72 + x) * bpp
            row.append(tuple(raw[o:o + 3]))
        rows.append(row)
    return rows


def show(rows):
    for row in rows:
        print("".join("#" if sum(p) > 300 else "+" if sum(p) > 60 else "." for p in row))


def dominant(rows):
    best = None
    for row in rows:
        for p in row:
            if best is None or sum(p) > sum(best):
                best = p
    return best  # raw byte order as the device reports it


def main(argv):
    cmd = argv[1]
    if cmd == "install":
        data = open(argv[2], "rb").read()
        st, body = call("POST", "/api/apps/stage", data, "application/octet-stream")
        print("stage", st, body[:300])
        key = json.loads(body)["install_key"]
        st, body = call("POST", f"/api/apps/install?install_key={key}")
        print("install", st, body)
    elif cmd == "launch":
        print(call("POST", f"/api/apps/launch?app_id={APP}"))
    elif cmd == "quit":
        print(call("POST", "/api/apps/quit"))
    elif cmd == "list":
        apps = json.loads(call("GET", "/api/apps/list")[1])["apps"]
        for a in apps:
            if "clicks" in a["id"]:
                print(a)
    elif cmd == "click":
        n = int(argv[2]) if len(argv) > 2 else 1
        d = float(argv[3]) if len(argv) > 3 else 0.25
        for _ in range(n):
            call("POST", "/api/input?key=ok")
            time.sleep(d)
    elif cmd == "screen":
        rows = screen()
        show(rows)
        print("brightest pixel (device byte order):", dominant(rows))
    elif cmd == "watch":
        secs = float(argv[2])
        fps = float(argv[3]) if len(argv) > 3 else 4
        end = time.time() + secs
        while time.time() < end:
            show(screen())
            print("-" * 72)
            time.sleep(1 / fps)


if __name__ == "__main__":
    main(sys.argv)
