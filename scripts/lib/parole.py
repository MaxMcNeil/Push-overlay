#!/usr/bin/env python3
"""parole.py <fichier> [début durée] → JSON des passages SANS parole [[a, b], …] (secondes, relatifs au début).
Détecteur de voix Silero (embarqué avec faster-whisper : gratuit, hors ligne) : il juge le son lui-même, pas le volume.
Chaise, claquements, souris, porte, voiture, moto = pas de parole. Jamais bloquant : [] si impossible."""
import json
import subprocess
import sys

MIN_VIDE, SR = 0.8, 16000


def zones(x):
    from faster_whisper.vad import VadOptions, get_speech_timestamps
    sp = get_speech_timestamps(x, VadOptions(threshold=0.35, min_silence_duration_ms=300, speech_pad_ms=100))
    return [[round(a["end"] / SR, 3), round(b["start"] / SR, 3)] for a, b in zip(sp, sp[1:])
            if (b["start"] - a["end"]) / SR >= MIN_VIDE]


def main():
    try:
        try:
            import faster_whisper  # noqa: F401
        except ImportError:
            for extra in (["--break-system-packages"], []):
                if subprocess.run([sys.executable, "-m", "pip", "install", "-q", *extra, "faster-whisper>=1.1,<2", "av<17"],
                                  stdout=sys.stderr).returncode == 0:
                    break
        import numpy as np
        cut = ["-ss", sys.argv[2], "-t", sys.argv[3]] if len(sys.argv) > 3 else []
        raw = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", *cut, "-i", sys.argv[1], "-vn",
                              "-ac", "1", "-ar", str(SR), "-f", "s16le", "-"], capture_output=True, timeout=1800).stdout
        x = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
        print(json.dumps(zones(x) if len(x) > SR else []))
    except Exception as e:  # noqa: BLE001
        print(f"détection de la voix impossible : {e}", file=sys.stderr)
        print("[]")


if __name__ == "__main__":
    main()
