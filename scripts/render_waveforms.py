import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from PIL import Image, ImageDraw

sys.stdout.reconfigure(encoding='utf-8')
root = Path(r"C:\vibecording-project\amen")
stems = root / "assets/audio/amen_dayvmen_hihat/stems"
out = root / "design/waves"
out.mkdir(parents=True, exist_ok=True)

W, H = 1200, 220
INK = (20, 20, 20, 255)
GAINS = {"kick": 1.0, "snare": 0.85, "hat": 0.46, "ghost": 0.62}

for name, gain in GAINS.items():
    y, sr = sf.read(stems / f"{name}.wav", always_2d=True)
    mono = y.mean(axis=1)
    edges = np.linspace(0, len(mono), W + 1).astype(int)
    peaks = np.array([
        np.max(np.abs(mono[a:b])) if b > a else 0.0
        for a, b in zip(edges[:-1], edges[1:])
    ])
    peaks = peaks / max(peaks.max(), 1e-9)
    peaks = (peaks ** 0.72) * gain
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    mid = H / 2
    for x, p in enumerate(peaks):
        h = p * (H * 0.46)
        d.line([(x, mid - h), (x, mid + h)], fill=INK, width=2)
    img.save(out / f"{name}.png")
    print("wrote", out / f"{name}.png", "display peak", round(float(peaks.max()), 3))