"""Generate 5 distinct alarm WAV files using Python's wave module.
No external deps. Output to assets/sounds/.
"""
import math
import os
import struct
import wave

OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "assets", "sounds")
os.makedirs(OUT_DIR, exist_ok=True)

SR = 22050  # sample rate

def envelope(n, total, attack=0.01, release=0.1):
    """Simple ADSR-ish: short attack and release to avoid clicks."""
    a = int(total * attack)
    r = int(total * release)
    if n < a:
        return n / max(a, 1)
    if n > total - r:
        return max(0.0, (total - n) / max(r, 1))
    return 1.0

def write_wav(path, samples):
    with wave.open(path, "w") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        frames = b"".join(struct.pack("<h", max(-32767, min(32767, int(s * 32767)))) for s in samples)
        w.writeframes(frames)

def tone(freq, dur, vol=0.6, harmonic=False):
    n = int(SR * dur)
    out = []
    for i in range(n):
        t = i / SR
        s = math.sin(2 * math.pi * freq * t)
        if harmonic:
            s += 0.4 * math.sin(2 * math.pi * freq * 2 * t)
            s += 0.2 * math.sin(2 * math.pi * freq * 3 * t)
            s /= 1.6
        out.append(s * vol * envelope(i, n))
    return out

def silence(dur):
    return [0.0] * int(SR * dur)

# 1) default - 두 음 비프 (삐-비)
def gen_default():
    s = tone(880, 0.18) + silence(0.06) + tone(660, 0.18) + silence(0.06) \
      + tone(880, 0.18) + silence(0.06) + tone(660, 0.18)
    write_wav(os.path.join(OUT_DIR, "alarm_default.wav"), s)

# 2) bell - 종소리(서스테인 + 하모닉)
def gen_bell():
    n = int(SR * 1.4)
    out = []
    f = 1200
    for i in range(n):
        t = i / SR
        s = math.sin(2 * math.pi * f * t) + 0.5 * math.sin(2 * math.pi * f * 2.01 * t) \
          + 0.3 * math.sin(2 * math.pi * f * 3.03 * t)
        s /= 1.8
        decay = math.exp(-2.5 * t)
        out.append(s * 0.7 * decay * envelope(i, n, attack=0.005, release=0.05))
    write_wav(os.path.join(OUT_DIR, "alarm_bell.wav"), out)

# 3) chime - 도-미-솔 차임
def gen_chime():
    s = tone(523, 0.30, harmonic=True) + tone(659, 0.30, harmonic=True) + tone(784, 0.50, harmonic=True)
    write_wav(os.path.join(OUT_DIR, "alarm_chime.wav"), s)

# 4) alert - 경보(고저 사이렌)
def gen_alert():
    n = int(SR * 1.2)
    out = []
    for i in range(n):
        t = i / SR
        # 사이렌: 600~1200Hz 왕복
        f = 600 + 600 * (0.5 + 0.5 * math.sin(2 * math.pi * 2.5 * t))
        s = math.sin(2 * math.pi * f * t)
        # 0.15s on / 0.05s off 패턴
        gate = 1.0 if (int(t / 0.20) % 1 == 0 and (t % 0.20) < 0.15) else 0.0
        out.append(s * 0.7 * gate * envelope(i, n, attack=0.002, release=0.05))
    write_wav(os.path.join(OUT_DIR, "alarm_alert.wav"), out)

# 5) melody - 짧은 멜로디 (도미솔도)
def gen_melody():
    notes = [(523, 0.20), (659, 0.20), (784, 0.20), (1047, 0.40)]
    s = []
    for f, d in notes:
        s += tone(f, d, vol=0.55, harmonic=True) + silence(0.04)
    write_wav(os.path.join(OUT_DIR, "alarm_melody.wav"), s)

if __name__ == "__main__":
    gen_default()
    gen_bell()
    gen_chime()
    gen_alert()
    gen_melody()
    for f in sorted(os.listdir(OUT_DIR)):
        p = os.path.join(OUT_DIR, f)
        print(f"{f}: {os.path.getsize(p)} bytes")
