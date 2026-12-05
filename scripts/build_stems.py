#!/usr/bin/env python3
"""
Build a four-part amen stem set from DrumSep output.

DrumSep (https://github.com/inagoy/drumsep, MIT) returns:
  bombo.wav      -> kick
  redoblante.wav -> snare (accents + ghost notes)
  platillos.wav  -> cymbals / hi-hats
  toms.wav       -> toms (often mostly bleed)

This script aligns those stems to the mixed source, splits the snare stem
into accented snares and ghost notes by onset velocity, gently high-passes
the cymbal stem, and writes a reproducible four-part set:

  kick.wav
  snare.wav
  hat.wav
  ghost.wav
  toms.wav   (optional / extra)

It also writes stems.json with alignment, onset and level metadata.

Usage:
  python scripts/build_stems.py \
    --source assets/audio/amen_dayvmen_hihat/source/dayvmen_hihat_preview.mp3 \
    --raw assets/audio/amen_dayvmen_hihat/raw_drumsep \
    --out assets/audio/amen_dayvmen_hihat/stems \
    --title "Dayvmen with Hihat" \
    --artist "apoplexia.music" \
    --license "CC0" \
    --source-url "https://freesound.org/people/apoplexia.music/sounds/82508/"
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import librosa
import numpy as np
import soundfile as sf
from scipy.signal import butter, correlate, sosfilt


def load(path: Path) -> tuple[np.ndarray, int]:
    audio, sr = sf.read(path, always_2d=True)
    return audio.astype(np.float64), int(sr)


def db(value: float) -> float:
    return float(20.0 * np.log10(max(value, 1e-12)))


def find_lag(source: np.ndarray, stems: np.ndarray) -> int:
    """Return the sample offset of the stems relative to the source.

    Positive means the stems start early (pad the start).
    Negative means the stems start late (trim the start).
    """
    s = source.mean(axis=1)
    m = stems.mean(axis=1)
    c = correlate(s, m, mode="full", method="fft")
    return int(np.argmax(c) - (len(m) - 1))


def align(stem: np.ndarray, lag: int, length: int) -> np.ndarray:
    if lag < 0:
        stem = stem[-lag:]
    elif lag > 0:
        stem = np.pad(stem, ((lag, 0), (0, 0)))
    if len(stem) < length:
        stem = np.pad(stem, ((0, length - len(stem)), (0, 0)))
    return stem[:length]


def smooth_mask(mask: np.ndarray, sr: int, ms: float = 5.0) -> np.ndarray:
    width = max(1, int(sr * ms / 1000.0))
    if width % 2 == 0:
        width += 1
    window = np.hanning(width)
    window /= window.sum()
    return np.convolve(mask, window, mode="same")


def split_snare(
    snare: np.ndarray,
    sr: int,
    threshold_db: float = -16.0,
    floor_db: float = -40.0,
) -> tuple[np.ndarray, np.ndarray, list[dict]]:
    """Split a snare stem into accented hits and ghost notes.

    Each detected onset owns the region until the next valid onset.  The
    region is routed to the accent or ghost bus based on its local peak.
    A short mask smoothing avoids clicks at region boundaries.
    """
    mono = snare.mean(axis=1)
    onsets = librosa.onset.onset_detect(
        y=mono, sr=sr, units="time", backtrack=False, delta=0.03, wait=3
    )

    # Smoothed amplitude envelope used to find the valley before each hit.
    width = max(1, int(0.010 * sr))
    envelope = np.convolve(np.abs(mono), np.ones(width) / width, mode="same")

    events: list[dict] = []
    for t in onsets:
        a = int(max(0, t * sr))
        b = int(min(len(mono), (t + 0.080) * sr))
        peak = float(np.max(np.abs(mono[a:b]))) if b > a else 0.0
        peak_db = db(peak)
        if peak_db <= floor_db:
            continue

        # The lowest point in the 60 ms before the onset is the gap between
        # the previous hit and this one. Regions run valley-to-valley so a
        # loud attack can never leak into the previous (ghost) region.
        va = int(max(0, (t - 0.060) * sr))
        vb = int(max(va + 1, t * sr))
        valley = va + int(np.argmin(envelope[va:vb]))

        events.append(
            {
                "time": round(float(t), 4),
                "valley_time": round(valley / sr, 4),
                "peak_db": round(peak_db, 2),
                "kind": "accent" if peak_db >= threshold_db else "ghost",
                "_valley": valley,
            }
        )

    mask = np.zeros(len(mono), dtype=np.float64)
    for i, event in enumerate(events):
        start = int(event["_valley"])
        if i + 1 < len(events):
            end = int(events[i + 1]["_valley"])
        else:
            end = len(mono)
        if end <= start:
            continue
        mask[start:end] = 1.0 if event["kind"] == "accent" else 0.0

    mask = smooth_mask(mask, sr, ms=2.0)
    mask = np.clip(mask, 0.0, 1.0)

    snare_out = snare * mask[:, None]
    ghost_out = snare * (1.0 - mask)[:, None]

    for event in events:
        event.pop("_valley", None)

    return snare_out, ghost_out, events


def highpass(audio: np.ndarray, sr: int, cutoff: float = 200.0) -> np.ndarray:
    sos = butter(4, cutoff, btype="high", fs=sr, output="sos")
    return sosfilt(sos, audio, axis=0)


def write(path: Path, audio: np.ndarray, sr: int) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    sf.write(path, np.clip(audio, -1.0, 1.0), sr, subtype="PCM_24")


def levels(audio: np.ndarray) -> dict:
    peak = float(np.max(np.abs(audio))) if audio.size else 0.0
    rms = float(np.sqrt(np.mean(audio**2))) if audio.size else 0.0
    return {
        "peak": round(peak, 6),
        "peak_dbfs": round(db(peak), 2),
        "rms": round(rms, 6),
        "rms_dbfs": round(db(rms), 2),
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--raw", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--title", default="")
    parser.add_argument("--artist", default="")
    parser.add_argument("--license", default="")
    parser.add_argument("--source-url", default="")
    parser.add_argument("--threshold-db", type=float, default=-16.0)
    parser.add_argument("--highpass-hz", type=float, default=200.0)
    parser.add_argument("--source-note", default="")
    parser.add_argument("--with-toms", action="store_true")
    args = parser.parse_args()

    source, sr = load(args.source)
    raw = {
        "kick": load(args.raw / "bombo.wav"),
        "snare": load(args.raw / "redoblante.wav"),
        "hat": load(args.raw / "platillos.wav"),
        "toms": load(args.raw / "toms.wav"),
    }

    for name, (audio, stem_sr) in raw.items():
        if stem_sr != sr:
            raise SystemExit(f"{name}: sample rate {stem_sr} != source {sr}")

    summed = sum(audio for audio, _ in raw.values())
    lag = find_lag(source, summed)
    length = len(source)

    aligned = {name: align(audio, lag, length) for name, (audio, _) in raw.items()}

    snare, ghost, events = split_snare(
        aligned["snare"], sr, threshold_db=args.threshold_db
    )
    hat = highpass(aligned["hat"], sr, cutoff=args.highpass_hz)

    # Fade the last 2 ms to avoid a click if the file is looped at the end.
    fade = max(1, int(sr * 0.002))
    ramp = np.linspace(1.0, 0.0, fade)[:, None]
    for arr in (aligned["kick"], snare, hat, ghost, aligned["toms"]):
        if len(arr) >= fade:
            arr[-fade:] *= ramp

    output = {
        "kick": aligned["kick"],
        "snare": snare,
        "hat": hat,
        "ghost": ghost,
    }
    if args.with_toms:
        output["toms"] = aligned["toms"]

    for name, audio in output.items():
        write(args.out / f"{name}.wav", audio, sr)

    # Residual check: aligned raw stems should reconstruct the source.
    reconstruction = sum(aligned.values())
    residual = source - reconstruction
    residual_db = db(
        np.sqrt(np.mean(residual**2)) / max(np.sqrt(np.mean(source**2)), 1e-12)
    )

    metadata = {
        "title": args.title,
        "artist": args.artist,
        "license": args.license,
        "source_url": args.source_url,
        "source_file": args.source.name,
        "source_note": args.source_note,
        "sample_rate": sr,
        "duration_seconds": round(length / sr, 6),
        "samples": length,
        "drumsep": {
            "model": "49469ca8 (DrumSep v1, inagoy/drumsep)",
            "license": "MIT",
            "raw_stems": ["bombo", "redoblante", "platillos", "toms"],
            "alignment_lag_samples": lag,
            "reconstruction_residual_db": round(residual_db, 2),
        },
        "snare_split": {
            "method": "onset peak velocity, valley-to-valley region",
            "threshold_db": args.threshold_db,
            "floor_db": -40.0,
            "accent_count": sum(e["kind"] == "accent" for e in events),
            "ghost_count": sum(e["kind"] == "ghost" for e in events),
            "events": events,
        },
        "highpass_hz": args.highpass_hz,
        "stems": {name: levels(audio) for name, audio in output.items()},
        "notes": [
            "kick = DrumSep bombo",
            "snare = accented hits from DrumSep redoblante",
            "ghost = low-velocity hits from DrumSep redoblante",
            "hat = DrumSep platillos, 200 Hz high-pass",
            "toms is optional; it is mostly bleed on this source",
        ],
    }
    (args.out / "stems.json").write_text(
        json.dumps(metadata, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(json.dumps(metadata, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
