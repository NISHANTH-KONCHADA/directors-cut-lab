"""Local smoke-test harness for Sarvam's latest TTS model.

Reads SARVAM_API_KEY and BETA_TTS_MODEL_ID from environment variables or .env.
Masks secrets and the private model ID in all terminal output and saved reports.
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
OUTPUT_DIR = BASE_DIR / "outputs"
REST_URL = "https://api.sarvam.ai/text-to-speech"
STREAM_URL = "https://api.sarvam.ai/text-to-speech/stream"
DEFAULT_TIMEOUT = 90

ALLOWED_EMOTION_TAGS = {
    "happy",
    "sad",
    "angry",
    "fear",
    "confused",
    "lust",
    "whisper",
    "shout",
}
ALLOWED_SOUND_TAGS = {"LAUGH", "CRY", "SIGH", "COUGH"}

ANGLE_TAG_RE = re.compile(r"</?([A-Za-z0-9_-]+)>")
SQUARE_TAG_RE = re.compile(r"\[/?([A-Za-z0-9_-]+)\]")


def load_dotenv_file(path: Path) -> None:
    """Minimal .env loader (no external dependency required)."""
    if not path.exists():
        return
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


def sanitize(value: str, api_key: str, model_id: str) -> str:
    """Redact API key and private model ID from any logged text."""
    text = value or ""
    if api_key:
        text = text.replace(api_key, "[REDACTED_KEY]")
    if model_id:
        text = text.replace(model_id, "[REDACTED_MODEL]")
    return text


def validate_script(text: str) -> list[str]:
    """Check documented constraints for Sarvam's latest TTS model."""
    issues: list[str] = []
    if len(text) > 500:
        issues.append(f"Text length {len(text)} exceeds the 500-char limit (tags included).")
    if not text.strip():
        issues.append("Text is empty.")

    stripped = re.sub(r"<[^>]+>|\[[^\]]+\]", "", text).strip()
    if not stripped:
        issues.append("Text contains only tags and no spoken words.")

    for m in ANGLE_TAG_RE.finditer(text):
        tag = m.group(1)
        if tag.lower() not in ALLOWED_EMOTION_TAGS:
            issues.append(f"Unsupported angle-bracket tag: {m.group(0)} (may be rewritten or read aloud).")
        elif tag != tag.lower():
            issues.append(f"Emotion tag should be lowercase: {m.group(0)}.")

    for m in SQUARE_TAG_RE.finditer(text):
        full = m.group(0)
        tag = m.group(1)
        if full.startswith("[/"):
            issues.append(f"Sound tags must not be closed: {full} (will be read aloud).")
        elif tag.upper() not in ALLOWED_SOUND_TAGS:
            issues.append(f"Unsupported sound tag: {full} (will be read aloud).")
        elif tag != tag.upper():
            issues.append(f"Sound tag should be uppercase: {full}.")

    if re.search(r"\((whisper|laugh|cry|sigh|cough|shout|angry|sad|happy)[^)]*\)", text, re.I):
        issues.append("Detected parenthetical stage direction; it will be read aloud.")

    return issues


def explain_status(code: int | None, is_stream: bool = False) -> str:
    if code == 200:
        return "OK — Sarvam's latest TTS model responded cleanly."
    if code == 400:
        if is_stream:
            return "HTTP 400 — Bad request, unsupported voice/language, >500 chars, or HTTP streaming is not enabled for this account."
        return "HTTP 400 — Check >500 chars, tag-only text, voice/language combo, or codec/sample-rate settings."
    if code == 403:
        return "HTTP 403 — Missing or invalid SARVAM_API_KEY."
    if code == 422:
        return "HTTP 422 — Early access to Sarvam's latest TTS model is NOT enabled for this account yet."
    if code in (429, 503, 504):
        return f"HTTP {code} — Service busy or slow. Respect Retry-After, wait, and retry or shorten text."
    return f"HTTP {code} — Unexpected response."


def rest_test(
    name: str,
    text: str,
    language_code: str,
    speaker: str,
    out_file: Path,
    api_key: str,
    model_id: str,
    pace: float | None = None,
    pitch: float | None = None,
    loudness: float | None = None,
    sample_rate: int | None = None,
    codec: str = "wav",
    timeout: int = DEFAULT_TIMEOUT,
) -> dict:
    payload: dict = {
        "text": text,
        "language_code": language_code,
        "model": model_id,
        "speaker": speaker,
        "output_audio_codec": codec,
    }
    if pace is not None:
        payload["pace"] = pace
    if pitch is not None:
        payload["pitch"] = pitch
    if loudness is not None:
        payload["loudness"] = loudness
    if sample_rate is not None:
        payload["speech_sample_rate"] = sample_rate

    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        REST_URL,
        data=data,
        method="POST",
        headers={
            "api-subscription-key": api_key,
            "Content-Type": "application/json; charset=utf-8",
        },
    )

    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
            elapsed = round(time.perf_counter() - t0, 2)
            body = json.loads(raw)
            audio_b64 = (body.get("audios") or [""])[0]
            audio_bytes = base64.b64decode(audio_b64) if audio_b64 else b""
            out_file.parent.mkdir(parents=True, exist_ok=True)
            out_file.write_bytes(audio_bytes)
            warnings = body.get("warnings") or []
            return {
                "test": name,
                "endpoint": "REST",
                "status": resp.status,
                "ok": True,
                "elapsed_sec": elapsed,
                "bytes": len(audio_bytes),
                "output_file": str(out_file.relative_to(BASE_DIR)),
                "request_id": body.get("request_id"),
                "warnings": warnings,
                "note": explain_status(resp.status),
            }
    except urllib.error.HTTPError as e:
        elapsed = round(time.perf_counter() - t0, 2)
        err_body = sanitize(e.read().decode("utf-8", errors="replace"), api_key, model_id)
        retry_after = e.headers.get("Retry-After")
        return {
            "test": name,
            "endpoint": "REST",
            "status": e.code,
            "ok": False,
            "elapsed_sec": elapsed,
            "retry_after": retry_after,
            "error": err_body[:800],
            "note": explain_status(e.code),
        }
    except Exception as e:
        elapsed = round(time.perf_counter() - t0, 2)
        return {
            "test": name,
            "endpoint": "REST",
            "status": None,
            "ok": False,
            "elapsed_sec": elapsed,
            "error": sanitize(str(e), api_key, model_id),
            "note": "Network or timeout error.",
        }


def stream_test(
    name: str,
    text: str,
    language_code: str,
    speaker: str,
    out_file: Path,
    api_key: str,
    model_id: str,
    timeout: int = DEFAULT_TIMEOUT,
) -> dict:
    payload = {
        "text": text,
        "language_code": language_code,
        "model": model_id,
        "speaker": speaker,
    }
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        STREAM_URL,
        data=data,
        method="POST",
        headers={
            "api-subscription-key": api_key,
            "Content-Type": "application/json; charset=utf-8",
        },
    )

    t0 = time.perf_counter()
    ttfb: float | None = None
    total_bytes = 0
    out_file.parent.mkdir(parents=True, exist_ok=True)

    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            warnings_hdr = resp.headers.get("x-tts-warnings")
            req_id = resp.headers.get("x-request-id") or resp.headers.get("request-id")
            with out_file.open("wb") as f:
                while True:
                    chunk = resp.read(4096)
                    if not chunk:
                        break
                    if ttfb is None:
                        ttfb = round(time.perf_counter() - t0, 2)
                    f.write(chunk)
                    total_bytes += len(chunk)
            elapsed = round(time.perf_counter() - t0, 2)
            return {
                "test": name,
                "endpoint": "HTTP Stream",
                "status": resp.status,
                "ok": True,
                "ttfb_sec": ttfb,
                "elapsed_sec": elapsed,
                "bytes": total_bytes,
                "output_file": str(out_file.relative_to(BASE_DIR)),
                "request_id": req_id,
                "x_tts_warnings": warnings_hdr,
                "note": explain_status(resp.status, is_stream=True),
            }
    except urllib.error.HTTPError as e:
        elapsed = round(time.perf_counter() - t0, 2)
        err_body = sanitize(e.read().decode("utf-8", errors="replace"), api_key, model_id)
        if out_file.exists() and total_bytes == 0:
            out_file.unlink()
        return {
            "test": name,
            "endpoint": "HTTP Stream",
            "status": e.code,
            "ok": False,
            "elapsed_sec": elapsed,
            "retry_after": e.headers.get("Retry-After"),
            "error": err_body[:800],
            "note": explain_status(e.code, is_stream=True),
        }
    except Exception as e:
        elapsed = round(time.perf_counter() - t0, 2)
        return {
            "test": name,
            "endpoint": "HTTP Stream",
            "status": None,
            "ok": False,
            "elapsed_sec": elapsed,
            "error": sanitize(str(e), api_key, model_id),
            "note": "Network or timeout error.",
        }


def sdk_test(
    text: str,
    language_code: str,
    speaker: str,
    out_file: Path,
    api_key: str,
    model_id: str,
    timeout: int = DEFAULT_TIMEOUT,
) -> dict:
    t0 = time.perf_counter()
    try:
        from sarvamai import SarvamAI
        from sarvamai.play import save
    except ImportError as e:
        return {
            "test": "sdk_rest_check",
            "endpoint": "Alpha SDK",
            "ok": False,
            "error": f"sarvamai SDK not installed in this environment: {e}",
        }

    try:
        client = SarvamAI(api_subscription_key=api_key, timeout=timeout)
        response = client.text_to_speech.convert(
            text=text,
            language_code=language_code,
            model=model_id,
            speaker=speaker,
        )
        out_file.parent.mkdir(parents=True, exist_ok=True)
        save(response, str(out_file))
        elapsed = round(time.perf_counter() - t0, 2)
        return {
            "test": "sdk_rest_check",
            "endpoint": "Alpha SDK",
            "ok": True,
            "elapsed_sec": elapsed,
            "bytes": out_file.stat().st_size,
            "output_file": str(out_file.relative_to(BASE_DIR)),
            "request_id": getattr(response, "request_id", None),
            "warnings": getattr(response, "warnings", None),
        }
    except Exception as e:
        elapsed = round(time.perf_counter() - t0, 2)
        return {
            "test": "sdk_rest_check",
            "endpoint": "Alpha SDK",
            "ok": False,
            "elapsed_sec": elapsed,
            "error": sanitize(str(e), api_key, model_id),
        }


def print_result(result: dict) -> None:
    label = "PASS" if result.get("ok") else "FAIL"
    print(f"\n[{label}] {result['test']} ({result['endpoint']})")
    for key in ("status", "ttfb_sec", "elapsed_sec", "bytes", "output_file", "request_id", "warnings", "x_tts_warnings", "retry_after", "note", "error"):
        val = result.get(key)
        if val not in (None, "", []):
            print(f"  {key}: {val}")


def main() -> int:
    load_dotenv_file(BASE_DIR / ".env")

    parser = argparse.ArgumentParser(description="Test Sarvam's latest TTS model locally.")
    parser.add_argument("--single", action="store_true", help="Run only 1 minimal English REST call (lowest credit usage).")
    parser.add_argument("--sdk", action="store_true", help="Test using the installed sarvamai alpha SDK.")
    parser.add_argument("--no-stream", action="store_true", help="Skip the HTTP streaming check.")
    parser.add_argument("--no-telugu", action="store_true", help="Skip the Telugu REST check.")
    parser.add_argument("--custom", action="store_true", help="Run a single custom request.")
    parser.add_argument("--lang", default="en-IN", help="language_code for --custom / --sdk.")
    parser.add_argument("--speaker", default="aparna_en_companion", help="speaker ID for --custom / --sdk.")
    parser.add_argument("--text", default="<happy>You came back! [LAUGH] I knew you would.", help="Text for --custom / --sdk.")
    parser.add_argument("--pace", type=float, default=None)
    parser.add_argument("--pitch", type=float, default=None)
    parser.add_argument("--loudness", type=float, default=None)
    parser.add_argument("--sample-rate", type=int, default=None)
    parser.add_argument("--codec", default="wav")
    args = parser.parse_args()

    api_key = os.environ.get("SARVAM_API_KEY", "").strip()
    model_id = os.environ.get("BETA_TTS_MODEL_ID", "").strip()

    if not api_key or not model_id:
        missing = []
        if not api_key:
            missing.append("SARVAM_API_KEY")
        if not model_id:
            missing.append("BETA_TTS_MODEL_ID")
        print(f"Missing required values in .env or environment: {', '.join(missing)}")
        print(f"Edit {BASE_DIR / '.env'} (gitignored) and re-run.")
        return 2

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    results: list[dict] = []

    if args.custom:
        issues = validate_script(args.text)
        if issues:
            print("Script validator warnings:")
            for issue in issues:
                print(f"  - {issue}")
        res = rest_test(
            name="custom_rest",
            text=args.text,
            language_code=args.lang,
            speaker=args.speaker,
            out_file=OUTPUT_DIR / f"custom.{args.codec}",
            api_key=api_key,
            model_id=model_id,
            pace=args.pace,
            pitch=args.pitch,
            loudness=args.loudness,
            sample_rate=args.sample_rate,
            codec=args.codec,
        )
        results.append(res)
        print_result(res)
    elif args.sdk:
        res = sdk_test(
            text=args.text,
            language_code=args.lang,
            speaker=args.speaker,
            out_file=OUTPUT_DIR / "sdk_test.wav",
            api_key=api_key,
            model_id=model_id,
        )
        results.append(res)
        print_result(res)
    else:
        en_res = rest_test(
            name="01_en_rest",
            text="<happy>You came back! [LAUGH] I knew you would.",
            language_code="en-IN",
            speaker="aparna_en_companion",
            out_file=OUTPUT_DIR / "01_en_rest.wav",
            api_key=api_key,
            model_id=model_id,
        )
        results.append(en_res)
        print_result(en_res)

        if not args.single and en_res.get("status") not in (403, 422):
            if not args.no_telugu:
                te_res = rest_test(
                    name="02_te_rest",
                    text="<happy>మీరు తిరిగి వచ్చారు! [LAUGH] నాకు తెలుసు, మీరు వస్తారని.",
                    language_code="te-IN",
                    speaker="kavitha_te_narration",
                    out_file=OUTPUT_DIR / "02_te_rest.wav",
                    api_key=api_key,
                    model_id=model_id,
                )
                results.append(te_res)
                print_result(te_res)

            if not args.no_stream:
                st_res = stream_test(
                    name="03_en_stream",
                    text="<happy>You came back! [LAUGH] I knew you would.",
                    language_code="en-IN",
                    speaker="aparna_en_companion",
                    out_file=OUTPUT_DIR / "03_en_stream.mp3",
                    api_key=api_key,
                    model_id=model_id,
                )
                results.append(st_res)
                print_result(st_res)

    report_path = OUTPUT_DIR / "test_report.json"
    report_path.write_text(json.dumps(results, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"\nSaved redacted report to {report_path.relative_to(BASE_DIR)}")
    return 0 if all(r.get("ok") for r in results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
