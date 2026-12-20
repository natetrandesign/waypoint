"""Run the voice accuracy trips through a language model and record what it returned.

Each trip is sent twice: as the clean text of its script, and as the whisper.cpp transcript of the
spoken script. The model gets the system prompt and output schema in src/voice/model-spec.json, the same
ones the app would send. Only the model's structured answer is kept, so the recordings can be replayed
by src/voice/model-accuracy.test.ts without calling the model again.

The model is called through the Claude Code command-line tool in print mode, with its tools, settings,
skills and MCP servers turned off and its system prompt replaced, so the call is close to a plain API call.

    python3 -I scripts/voice_model_run.py --claude "<path to claude>" --model claude-opus-5-5 --effort medium \
        --out src/voice/fixtures/model-claude-opus-5-5.json \
        src/voice/fixtures/sim-cases.json:src/voice/fixtures/sim-transcripts.json \
        src/voice/fixtures/holdout-cases.json:src/voice/fixtures/holdout-transcripts.json
"""

import argparse
import json
import re
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

SPEC = Path(__file__).resolve().parent.parent / "src" / "voice" / "model-spec.json"


def spoken(script: str) -> str:
    """The script as a speech engine would hear it: pause marks removed. Matches spoken() in score.ts."""
    return re.sub(r"\s+", " ", re.sub(r"\[\[pause \d+(\.\d+)?\]\]", " ", script)).strip()


def call(claude: str, model: str, effort: str, system: str, schema: str, text: str, cwd: str) -> dict:
    proc = subprocess.run(
        [
            claude, "-p",
            "--model", model,
            "--effort", effort,
            "--system-prompt", system,
            "--json-schema", schema,
            "--tools", "",
            "--setting-sources", "",
            "--strict-mcp-config",
            "--disable-slash-commands",
            "--no-session-persistence",
            "--output-format", "json",
        ],
        input=text,
        capture_output=True,
        text=True,
        cwd=cwd,
        timeout=300,
    )
    if proc.returncode != 0 and not proc.stdout.strip():
        raise RuntimeError(f"claude exited {proc.returncode}: {proc.stderr.strip()[-400:]}")
    reply = json.loads(proc.stdout)
    if reply.get("is_error"):
        raise RuntimeError(f"claude reported an error: {str(reply.get('result'))[:400]}")
    if reply.get("structured_output") is None:
        raise RuntimeError(f"no structured output, stop reason {reply.get('stop_reason')}")
    return {
        "output": reply["structured_output"],
        "ms": reply.get("duration_api_ms"),
        "usd": reply.get("total_cost_usd"),
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--claude", required=True, help="path to the Claude Code command-line tool")
    ap.add_argument("--model", required=True)
    ap.add_argument("--effort", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("sets", nargs="+", help="cases.json:transcripts.json")
    args = ap.parse_args()

    spec = json.loads(SPEC.read_text())
    system, schema = spec["system"], json.dumps(spec["schema"])

    jobs = []
    for pair in args.sets:
        cases_path, transcripts_path = pair.split(":")
        cases = json.loads(Path(cases_path).read_text())
        heard = {t["id"]: t["transcript"] for t in json.loads(Path(transcripts_path).read_text())}
        for c in cases:
            if c["id"] not in heard:
                raise SystemExit(f"No transcript for case {c['id']}")
            jobs.append((c["id"], "text", spoken(c["script"])))
            jobs.append((c["id"], "audio", heard[c["id"]]))

    # An empty folder, so no project instructions are picked up.
    cwd = tempfile.mkdtemp(prefix="voice-model-")

    def run(job):
        case_id, kind, text = job
        try:
            result = call(args.claude, args.model, args.effort, system, schema, text, cwd)
            print(f"#{case_id} {kind} ok {result['ms']} ms", flush=True)
            return {"id": case_id, "input": kind, **result}
        except Exception as e:  # recorded and reported below, never dropped
            print(f"#{case_id} {kind} FAILED {e}", flush=True)
            return {"id": case_id, "input": kind, "error": str(e)}

    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        results = list(pool.map(run, jobs))

    results.sort(key=lambda r: (r["id"], r["input"]))
    Path(args.out).write_text(
        json.dumps({"model": args.model, "effort": args.effort, "results": results}, indent=1, ensure_ascii=False) + "\n"
    )
    failed = [r for r in results if "error" in r]
    usd = sum(r.get("usd") or 0 for r in results)
    print(f"{len(results) - len(failed)}/{len(results)} answered, about ${usd:.2f}, written to {args.out}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
