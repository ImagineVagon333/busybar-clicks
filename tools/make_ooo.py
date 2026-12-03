"""Synthesises src/sounds/ooo.snd: an original crowd-style "ooooh" (no samples, no copyrighted material).

Format of a BUSY Bar .snd, worked out from the stock sounds: raw PCM, signed 16-bit little-endian, mono,
22050 Hz, no header (the tones of the stock sounds come out as exact musical notes at 22050 Hz).

Run with: python -I tools/make_ooo.py
"""
import math
import os
import random
import struct

SR = 22050
DUR = 1.9
N = int(SR * DUR)
PEAK = 15000  # stock sounds peak around 12000

random.seed(7)


def resonator(freq: float, bw: float):
    r = math.exp(-math.pi * bw / SR)
    b1 = 2 * r * math.cos(2 * math.pi * freq / SR)
    b2 = -r * r
    gain = 1 - r
    y1 = y2 = 0.0

    def step(x: float) -> float:
        nonlocal y1, y2
        y = gain * x + b1 * y1 + b2 * y2
        y2, y1 = y1, y
        return y

    return step


def pitch(t: float) -> float:
    """Rises into the "ooh", holds, then sags like a crowd running out of breath."""
    if t < 0.45:
        u = t / 0.45
        return 150 + 85 * (1 - (1 - u) ** 2)
    return 235 - 55 * ((t - 0.45) / (DUR - 0.45)) ** 1.5


def envelope(t: float) -> float:
    if t < 0.10:
        return t / 0.10
    swell = 1 + 0.25 * math.sin(math.pi * min(1.0, (t - 0.10) / 0.9))
    if t > DUR - 0.55:
        return max(0.0, (DUR - t) / 0.55) * swell
    return swell


VOICES = 6
voices = []
for v in range(VOICES):
    detune = 1 + (v - (VOICES - 1) / 2) * 0.018 + random.uniform(-0.004, 0.004)
    vib_rate = 5.0 + random.uniform(-0.6, 0.9)
    vib_depth = 0.012 + random.uniform(0, 0.008)
    vib_phase = random.uniform(0, math.tau)
    # Vowel "o": F1 ~ 500, F2 ~ 850, F3 ~ 2500, each voice a little different.
    shift = 1 + random.uniform(-0.07, 0.07)
    filters = [
        (resonator(500 * shift, 90), 1.0),
        (resonator(850 * shift, 110), 0.55),
        (resonator(2500 * shift, 220), 0.12),
    ]
    start = random.uniform(0, 0.06)
    voices.append([detune, vib_rate, vib_depth, vib_phase, filters, start, 0.0])

out = []
for n in range(N):
    t = n / SR
    mix = 0.0
    for voice in voices:
        detune, vib_rate, vib_depth, vib_phase, filters, start, phase = voice
        if t < start:
            continue
        tt = t - start
        f0 = pitch(tt) * detune * (1 + vib_depth * math.sin(math.tau * vib_rate * tt + vib_phase))
        phase += f0 / SR
        phase -= math.floor(phase)
        voice[6] = phase
        # Band-limited-ish glottal source: a sawtooth with a soft knee, plus a breath of noise.
        src = (2 * phase - 1) * (1 - 0.35 * phase) + random.uniform(-0.04, 0.04)
        sig = 0.0
        for fn, g in filters:
            sig += g * fn(src)
        mix += sig * envelope(tt)
    out.append(mix)

peak = max(abs(x) for x in out) or 1.0
scale = PEAK / peak
samples = [max(-32768, min(32767, int(round(x * scale)))) for x in out]

# Short fade-in so the first sample is exactly 0 like the stock sounds.
for i in range(32):
    samples[i] = int(samples[i] * i / 32)

dest = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src", "sounds")
os.makedirs(dest, exist_ok=True)
path = os.path.join(dest, "ooo.snd")
with open(path, "wb") as f:
    f.write(struct.pack("<%dh" % len(samples), *samples))
print(path, len(samples) * 2, "bytes,", round(len(samples) / SR, 2), "s, peak", max(abs(s) for s in samples))
