"""Captures the app's PERF console lines from the bar CLI (TCP 23, `log debug`) while clicking.

    python -I tools/perf.py [clicks] [delay_s]
"""
import socket
import sys
import threading
import time

sys.path.insert(0, __file__.rsplit("\\", 1)[0] if "\\" in __file__ else ".")
import bar  # noqa: E402

clicks = int(sys.argv[1]) if len(sys.argv) > 1 else 12
delay = float(sys.argv[2]) if len(sys.argv) > 2 else 0.12

s = socket.create_connection(("10.0.4.20", 23), timeout=5)
s.settimeout(0.5)
buf = b""


def drain(seconds):
    global buf
    end = time.time() + seconds
    while time.time() < end:
        try:
            d = s.recv(8192)
            if not d:
                break
            buf += d
        except Exception:
            pass


drain(1.0)
s.sendall(b"log debug\r\n")
drain(1.0)


def clicker():
    time.sleep(0.5)
    bar.main(["bar", "click", str(clicks), str(delay)])


t = threading.Thread(target=clicker)
t.start()
drain(clicks * (delay + 0.12) + 4.0)
t.join()
s.sendall(b"\x03")
time.sleep(0.3)
text = buf.decode("utf-8", "replace")
for line in text.splitlines():
    if "imaginevagon333" in line:
        print(line.strip())
