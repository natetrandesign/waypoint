"""Speaks the voice test trips with macOS voices and transcribes them with whisper.cpp.

Each script's [[pause N]] marks become N seconds of real silence, so the recogniser hears the
thinking pauses. The transcripts are written to a JSON file that src/voice/accuracy.test.ts scores.

Needs: macOS `say`, ffmpeg, and whisper-cli from Homebrew's whisper-cpp, plus a ggml model file.

    python3 -I scripts/voice_sim_audio.py src/voice/fixtures/sim-cases.json \
        --model /path/to/ggml-base.en.bin --out src/voice/fixtures/sim-transcripts.json

Several case files can be given. Audio goes to a temporary folder and is deleted afterwards.
"""

import argparse
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

# Different accents and speeds, so the test is not one voice reading ten times.
VOICES = [
    ("Eddy (English (US))", 180),
    ("Flo (English (US))", 175),
    ("Daniel", 170),
    ("Karen", 185),
    ("Reed (English (US))", 195),
    ("Moira", 170),
    ("Aman", 175),
    ("Flo (English (UK))", 165),
    ("Kathy", 180),
    ("Reed (English (UK))", 190),
]

PAUSE = re.compile(r"\[\[pause (\d+(?:\.\d+)?)\]\]")


def run(cmd: list[str], timeout: float = 300) -> str:
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    if result.returncode != 0:
        raise RuntimeError(f"{cmd[0]} failed ({result.returncode}): {result.stderr.strip()[-400:]}")
    return result.stdout


def to_say_markup(script: str) -> str:
    """Pause marks become say's silence command, in milliseconds."""
    return PAUSE.sub(lambda m: f" [[slnc {int(float(m.group(1)) * 1000)}]] ", script)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("cases", nargs="+", type=Path)
    parser.add_argument("--model", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()

    if not args.model.is_file():
        sys.exit(f"Model file not found: {args.model}")

    cases = [c for path in args.cases for c in json.loads(path.read_text())]
    results = []
    with tempfile.TemporaryDirectory() as tmp:
        for n, case in enumerate(cases):
            aiff = Path(tmp) / f"case-{case['id']}.aiff"
            wav = aiff.with_suffix(".wav")
            # `say` sometimes hangs on a voice. Give it a minute, then use the next voice and record which one spoke.
            for attempt in range(3):
                voice, rate = VOICES[(n + attempt) % len(VOICES)]
                try:
                    run(["say", "-v", voice, "-r", str(rate), "-o", str(aiff), to_say_markup(case["script"])], timeout=60)
                    break
                except subprocess.TimeoutExpired:
                    print(f"#{case['id']} {voice} timed out, trying the next voice", flush=True)
            else:
                raise RuntimeError(f"say timed out three times on case {case['id']}")
            run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(aiff), "-ar", "16000", "-ac", "1", str(wav)])
            seconds = float(run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(wav)]).strip())
            text = run(["whisper-cli", "-m", str(args.model), "-f", str(wav), "-l", "en", "-nt", "-np"])
            text = " ".join(text.split())
            results.append({"id": case["id"], "voice": voice, "rate": rate, "seconds": round(seconds, 1), "transcript": text})
            print(f"#{case['id']} {voice} {seconds:.1f}s: {text}", flush=True)

    args.out.write_text(json.dumps(results, indent=2, ensure_ascii=False) + "\n")
    print(f"Wrote {len(results)} transcripts to {args.out}")


if __name__ == "__main__":
    main()
