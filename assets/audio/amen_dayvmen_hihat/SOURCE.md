# Source & License

## Audio

- **Title:** Dayvmen with Hihat
- **Artist:** apoplexia.music
- **Source:** Freesound #82508
- **URL:** https://freesound.org/people/apoplexia.music/sounds/82508/
- **License:** CC0 1.0 (public domain dedication)
- **License text:** "You can copy, modify, distribute and perform the sound, even for commercial purposes, all without the need of asking permission to the author."
- **Original format:** 44.1 kHz / 16-bit / stereo / 7.875 s / ~1.3 MB WAV
- **In this repo:** `source/dayvmen_hihat_preview.mp3` — Freesound HQ preview (~192 kbps). The original WAV requires a free Freesound login. Replace the preview with the WAV and re-run `scripts/build_stems.py` before release.

## Separation

- **Model:** DrumSep v1 (signature `49469ca8`) by Iñaki Goyeneche
- **Repo:** https://github.com/inagoy/drumsep
- **License:** MIT
- **Raw stems:** `bombo` (kick), `redoblante` (snare), `platillos` (cymbals), `toms`
- **Alignment:** -1105 samples (~25.06 ms) trimmed from each raw stem
- **Reconstruction residual:** -30.36 dB against the source
- **Output:** 44.1 kHz / stereo / 24-bit WAV, 7.875011 s, 347,288 samples

## Ghost split

- Onset detection on the snare stem; region from the valley before each onset to the next valley.
- Accent if the 80 ms peak is >= -16 dBFS; ghost if it is between -16 and -40 dBFS.
- 2 ms mask smoothing.
- Result: 10 accents / 12 ghosts. See `stems/stems.json` for every event.

## Notes

- CC0 covers the recording/performance. The underlying composition (the Amen break pattern) may still be protected in some jurisdictions. For a commercial release, consider the DayvFunk variation (also CC0), a commissioned new recording with a written assignment, or legal review.
- Credit is not required by CC0, but recommended:

```text
Amen break: "Dayvmen with Hihat" by apoplexia.music (Freesound #82508), CC0.
Stem separation: DrumSep by Iñaki Goyeneche (MIT).
```