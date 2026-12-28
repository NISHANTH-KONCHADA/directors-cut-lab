"""FastAPI server for Director's Cut Lab.

Run locally with:
    .\\.venv\\Scripts\\python.exe -m uvicorn backend.main:app --reload --port 8000
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import os
import random
import threading
import time
import uuid
from collections import defaultdict, deque
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, PlainTextResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .catalog import (
    DURATIONS,
    EMOTION_ARCS,
    EMOTION_TAGS,
    FLASH_TTS_LABEL,
    FORMATS,
    LANGUAGES,
    LATEST_TTS_LABEL,
    PRESETS,
    REGISTERS,
    SOUND_TAGS,
    VOICE_ARCHETYPES,
)
from .rules import strip_tags, validate_beat_text
from .sarvam_service import BASE_DIR, STUDIO_DIR, SarvamService

app = FastAPI(title="Director's Cut Lab API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

service = SarvamService()

# ---------------------------------------------------------------------------
# Credit Guard: per-device + per-IP + global daily caps (0 = disabled locally)
# ---------------------------------------------------------------------------
_RATE_LIMIT_PER_MIN = int(os.environ.get("PUBLIC_DEMO_LIMIT_PER_MIN", "0") or "0")
_PER_DEVICE_DAILY = int(os.environ.get("PUBLIC_PER_DEVICE_DAILY_LIMIT", "0") or "0")
_PER_IP_DAILY = int(os.environ.get("PUBLIC_PER_IP_DAILY_LIMIT", "0") or "0")
_GLOBAL_DAILY = int(os.environ.get("PUBLIC_GLOBAL_DAILY_LIMIT", "0") or "0")
_PUBLIC_LIMITS_ON = any(
    x > 0 for x in (_RATE_LIMIT_PER_MIN, _PER_DEVICE_DAILY, _PER_IP_DAILY, _GLOBAL_DAILY)
)
_QUOTA_PATH = BASE_DIR / "outputs" / "demo_quota.json"
_QUOTA_LOCK = threading.Lock()
_RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)


def _utc_day() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def _load_quota() -> dict[str, Any]:
    day = _utc_day()
    if _QUOTA_PATH.exists():
        try:
            data = json.loads(_QUOTA_PATH.read_text(encoding="utf-8"))
            if data.get("day") == day:
                return data
        except Exception:
            pass
    return {"day": day, "global": 0, "devices": {}, "ips": {}}


def _save_quota(data: dict[str, Any]) -> None:
    try:
        _QUOTA_PATH.parent.mkdir(parents=True, exist_ok=True)
        _QUOTA_PATH.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    except Exception:
        pass


def _client_ip(request: Request) -> str:
    return (
        request.headers.get("x-forwarded-for", "").split(",")[0].strip()
        or request.headers.get("cf-connecting-ip", "").strip()
        or (request.client.host if request.client else "unknown")
    )


def _device_key(request: Request) -> str:
    # Combine persistent client header or cookie; fall back to hashed IP + user-agent.
    hdr = request.headers.get("x-device-id", "").strip()
    ck = request.cookies.get("dcl_device", "").strip()
    raw = hdr or ck or f"{_client_ip(request)}|{request.headers.get('user-agent', '')}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]


@app.middleware("http")
async def attach_device_cookie(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/") and "dcl_device" not in request.cookies:
        dev_id = request.headers.get("x-device-id", "").strip() or uuid.uuid4().hex
        response.set_cookie(
            key="dcl_device",
            value=dev_id[:64],
            max_age=60 * 60 * 24 * 30,
            httponly=True,
            samesite="lax",
        )
    return response


def _check_rate_limit(request: Request, cost: int = 1) -> None:
    if not _PUBLIC_LIMITS_ON:
        return
    ip = _client_ip(request)
    dev = _device_key(request)

    if _RATE_LIMIT_PER_MIN > 0:
        now = time.monotonic()
        for bucket_key in (f"ip:{ip}", f"dev:{dev}"):
            bucket = _RATE_BUCKETS[bucket_key]
            while bucket and now - bucket[0] > 60.0:
                bucket.popleft()
            if len(bucket) >= _RATE_LIMIT_PER_MIN:
                raise HTTPException(
                    status_code=429,
                    detail=f"Slow down a moment — max {_RATE_LIMIT_PER_MIN} requests/min per device.",
                )
        _RATE_BUCKETS[f"ip:{ip}"].append(now)
        _RATE_BUCKETS[f"dev:{dev}"].append(now)

    with _QUOTA_LOCK:
        q = _load_quota()
        g_used = int(q.get("global", 0))
        d_used = int(q.get("devices", {}).get(dev, 0))
        i_used = int(q.get("ips", {}).get(ip, 0))

        if _GLOBAL_DAILY > 0 and g_used + cost > _GLOBAL_DAILY:
            raise HTTPException(
                status_code=429,
                detail="Today's shared demo credit budget has been reached. Please try again tomorrow or run locally with your own Sarvam API key.",
            )
        if _PER_DEVICE_DAILY > 0 and d_used + cost > _PER_DEVICE_DAILY:
            raise HTTPException(
                status_code=429,
                detail=f"Daily demo limit reached ({_PER_DEVICE_DAILY} generations/day per device) to protect hackathon credits. Try again tomorrow or run locally with your own Sarvam API key!",
            )
        if _PER_IP_DAILY > 0 and i_used + cost > _PER_IP_DAILY:
            raise HTTPException(
                status_code=429,
                detail=f"Daily network limit reached ({_PER_IP_DAILY} generations/day per IP) to protect hackathon credits. Try again tomorrow or run locally with your own Sarvam API key!",
            )

        q["global"] = g_used + cost
        q.setdefault("devices", {})[dev] = d_used + cost
        q.setdefault("ips", {})[ip] = i_used + cost
        _save_quota(q)


@app.get("/api/quota")
async def get_quota(request: Request) -> dict:
    if not _PUBLIC_LIMITS_ON:
        return {"enabled": False}
    ip = _client_ip(request)
    dev = _device_key(request)
    with _QUOTA_LOCK:
        q = _load_quota()
        g_used = int(q.get("global", 0))
        d_used = int(q.get("devices", {}).get(dev, 0))
        i_used = int(q.get("ips", {}).get(ip, 0))
    return {
        "enabled": True,
        "day": q.get("day"),
        "device_used": d_used,
        "device_limit": _PER_DEVICE_DAILY,
        "device_remaining": max(0, _PER_DEVICE_DAILY - d_used) if _PER_DEVICE_DAILY > 0 else None,
        "ip_remaining": max(0, _PER_IP_DAILY - i_used) if _PER_IP_DAILY > 0 else None,
        "global_remaining": max(0, _GLOBAL_DAILY - g_used) if _GLOBAL_DAILY > 0 else None,
    }


class DirectRequest(BaseModel):
    prompt: str = ""
    doc_context: str = ""
    format: str = "ad"
    duration: str = "30s"
    language_code: str = "en-IN"
    cast_count: int = 2
    arc: str = "auto"
    preferred_voices: list[str] = []


class TranslateRequest(BaseModel):
    beats: list[dict[str, Any]]
    target_language: str
    style_register: str = Field(default="modern-colloquial", alias="register")

    model_config = {"populate_by_name": True}


class TransliterateRequest(BaseModel):
    text: str
    target_language: str
    source_language: str = "auto"


class ValidateRequest(BaseModel):
    text: str


class BeatRenderRequest(BaseModel):
    beat: dict[str, Any]
    take_count: int = Field(default=1, ge=1, le=3)
    use_latest: bool = True


class BatchRenderRequest(BaseModel):
    beats: list[dict[str, Any]]
    use_latest: bool = True


class StitchRequest(BaseModel):
    clips: list[dict[str, Any]]


class BlindABRequest(BaseModel):
    text: str
    language_code: str = "en-IN"
    speaker: str = "aparna_en_companion"
    pace: float = 1.0
    pitch: float = 0.0
    loudness: float = 1.0


class BlindVoteRequest(BaseModel):
    match_id: str
    choice: str  # "A", "B", or "tie"


class FadeCheckRequest(BaseModel):
    beats: list[dict[str, Any]]


class PersonaClashRequest(BaseModel):
    text: str
    language_code: str = "en-IN"
    speakers: list[str] = []


class AuditRequest(BaseModel):
    filename: str
    intended_text: str
    language_code: str = "en-IN"


@app.api_route("/api/health", methods=["GET", "HEAD"])
async def health() -> dict:
    return {"ok": True, "status": service.status()}


@app.get("/api/config")
async def get_config() -> dict:
    return {
        "app_name": "Director's Cut Lab",
        "subtitle": "Indic Audio Director & Acting Lab",
        "latest_tts_label": LATEST_TTS_LABEL,
        "flash_tts_label": FLASH_TTS_LABEL,
        "status": service.status(),
        "formats": FORMATS,
        "durations": DURATIONS,
        "emotion_arcs": EMOTION_ARCS,
        "emotion_tags": EMOTION_TAGS,
        "sound_tags": SOUND_TAGS,
        "languages": LANGUAGES,
        "registers": REGISTERS,
        "voices": VOICE_ARCHETYPES,
        "presets": PRESETS,
    }


@app.post("/api/validate-beat")
async def validate_beat(req: ValidateRequest) -> dict:
    return {"chars": len(req.text), "issues": validate_beat_text(req.text)}


@app.post("/api/direct")
async def direct_script(req: DirectRequest, request: Request) -> dict:
    _check_rate_limit(request)
    if not req.prompt.strip() and not req.doc_context.strip():
        raise HTTPException(status_code=400, detail="Enter an idea, paste a script, or upload a document first.")
    try:
        return await service.direct_script(
            user_input=req.prompt,
            format_id=req.format,
            duration_id=req.duration,
            language_code=req.language_code,
            cast_count=req.cast_count,
            arc_id=req.arc,
            doc_context=req.doc_context,
            preferred_voices=req.preferred_voices,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/translate")
async def translate_beats(req: TranslateRequest, request: Request) -> dict:
    _check_rate_limit(request)
    translated = await service.translate_beats(req.beats, req.target_language, req.style_register)
    return {"beats": translated, "language_code": req.target_language, "register": req.style_register}


@app.post("/api/transliterate")
async def transliterate(req: TransliterateRequest, request: Request) -> dict:
    _check_rate_limit(request)
    return await service.transliterate_text(req.text, req.target_language, req.source_language)


@app.post("/api/parse-doc")
async def parse_doc(request: Request, file: UploadFile = File(...)) -> dict:
    _check_rate_limit(request)
    content = await file.read()
    if len(content) > 12 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File too large (max 12 MB).")
    res = await service.parse_document_bytes(file.filename or "document.bin", content, file.content_type or "")
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res.get("error") or "Document parsing failed.")
    return res


@app.post("/api/transcribe-voice")
async def transcribe_voice(request: Request, file: UploadFile = File(...), language_code: str = Form("unknown")) -> dict:
    _check_rate_limit(request)
    suffix = Path(file.filename or "voice.webm").suffix or ".webm"
    tmp = STUDIO_DIR / f"mic_{uuid.uuid4().hex[:8]}{suffix}"
    tmp.write_bytes(await file.read())
    try:
        res = await service.transcribe_audio_file(tmp, language_code=language_code, mode="codemix")
        if not res.get("ok"):
            raise HTTPException(status_code=400, detail=res.get("error") or "Transcription failed.")
        return res
    finally:
        if tmp.exists():
            tmp.unlink()


@app.post("/api/render-beat")
async def render_single_beat(req: BeatRenderRequest, request: Request) -> dict:
    _check_rate_limit(request)
    b = req.beat
    take_count = min(req.take_count, 2) if _PUBLIC_LIMITS_ON else req.take_count
    sem = asyncio.Semaphore(3)

    async def _take(i: int) -> dict:
        async with sem:
            res = await service.generate_tts_rest(
                text=str(b.get("text") or ""),
                language_code=str(b.get("language_code") or "en-IN"),
                speaker=str(b.get("voice_id") or "aparna_en_companion"),
                use_latest=req.use_latest,
                pace=float(b.get("pace") or 1.0),
                pitch=float(b.get("pitch") or 0.0),
                loudness=float(b.get("loudness") or 1.0),
                sample_rate=22050,
                codec="wav",
            )
            return {"take": i + 1, **res}

    takes = await asyncio.gather(*[_take(i) for i in range(take_count)])
    return {"beat_id": b.get("id"), "takes": takes}


@app.post("/api/render-beats-stream")
async def render_beats_stream(req: BatchRenderRequest, request: Request) -> StreamingResponse:
    """Bounded-parallel SSE stream: each beat lights up playable as soon as it finishes."""
    _check_rate_limit(request)
    beats_to_render = req.beats[:6] if _PUBLIC_LIMITS_ON else req.beats
    sem = asyncio.Semaphore(3)

    async def event_gen():
        queue: asyncio.Queue[dict | None] = asyncio.Queue()

        async def _worker(beat: dict) -> None:
            beat_id = beat.get("id")
            await queue.put({"event": "beat_started", "beat_id": beat_id})
            async with sem:
                res = await service.generate_tts_rest(
                    text=str(beat.get("text") or ""),
                    language_code=str(beat.get("language_code") or "en-IN"),
                    speaker=str(beat.get("voice_id") or "aparna_en_companion"),
                    use_latest=req.use_latest,
                    pace=float(beat.get("pace") or 1.0),
                    pitch=float(beat.get("pitch") or 0.0),
                    loudness=float(beat.get("loudness") or 1.0),
                    sample_rate=22050,
                    codec="wav",
                )
            await queue.put({"event": "beat_done", "beat_id": beat_id, "result": res})

        tasks = [asyncio.create_task(_worker(b)) for b in beats_to_render]

        async def _close_when_done() -> None:
            await asyncio.gather(*tasks, return_exceptions=True)
            await queue.put(None)

        closer = asyncio.create_task(_close_when_done())
        try:
            while True:
                item = await queue.get()
                if item is None:
                    yield f"data: {json.dumps({'event': 'all_done'})}\n\n"
                    break
                yield f"data: {json.dumps(item, ensure_ascii=False)}\n\n"
        finally:
            if not closer.done():
                closer.cancel()

    return StreamingResponse(event_gen(), media_type="text/event-stream")


@app.post("/api/stitch")
async def stitch(req: StitchRequest) -> dict:
    try:
        return service.stitch_scene(req.clips)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/api/lab/blind-ab")
async def lab_blind_ab(req: BlindABRequest, request: Request) -> dict:
    _check_rate_limit(request)
    if not req.text.strip():
        raise HTTPException(status_code=400, detail="Beat text cannot be empty.")

    res_latest, res_flash = await asyncio.gather(
        service.generate_tts_rest(
            text=req.text,
            language_code=req.language_code,
            speaker=req.speaker,
            use_latest=True,
            pace=req.pace,
            pitch=req.pitch,
            loudness=req.loudness,
            sample_rate=22050,
            codec="wav",
        ),
        service.generate_tts_rest(
            text=req.text,
            language_code=req.language_code,
            speaker=req.speaker,
            use_latest=False,
            pace=req.pace,
            pitch=req.pitch,
            loudness=req.loudness,
            sample_rate=22050,
            codec="wav",
        ),
    )
    if not res_latest.get("ok") or not res_flash.get("ok"):
        raise HTTPException(
            status_code=400,
            detail=f"A/B generation failed — latest: {res_latest.get('error') or 'ok'} | flash: {res_flash.get('error') or 'ok'}",
        )

    swap = random.choice([True, False])
    a_key, a_res = ("flash", res_flash) if swap else ("latest", res_latest)
    b_key, b_res = ("latest", res_latest) if swap else ("flash", res_flash)

    match_id = uuid.uuid4().hex[:10]
    service.telemetry.save_ab_match(
        match_id,
        {
            "A": {"key": a_key, "res": a_res},
            "B": {"key": b_key, "res": b_res},
            "text": req.text,
            "language_code": req.language_code,
            "speaker": req.speaker,
        },
    )
    return {
        "match_id": match_id,
        "text": strip_tags(req.text),
        "voice_a": {"label": "Voice A", "audio_url": a_res["audio_url"], "duration_sec": a_res.get("duration_sec")},
        "voice_b": {"label": "Voice B", "audio_url": b_res["audio_url"], "duration_sec": b_res.get("duration_sec")},
    }


@app.post("/api/lab/blind-vote")
async def lab_blind_vote(req: BlindVoteRequest) -> dict:
    match = service.telemetry.get_ab_match(req.match_id)
    if not match:
        raise HTTPException(status_code=404, detail="Match not found or expired.")
    choice = req.choice if req.choice in ("A", "B", "tie") else "tie"
    winner_key = "tie" if choice == "tie" else match[choice]["key"]
    vote = service.telemetry.record_ab_vote(
        {
            "match_id": req.match_id,
            "choice": choice,
            "winner_key": winner_key,
            "winner_label": (
                "Tie"
                if winner_key == "tie"
                else (LATEST_TTS_LABEL if winner_key == "latest" else FLASH_TTS_LABEL)
            ),
            "language_code": match["language_code"],
            "speaker": match["speaker"],
        }
    )
    return {
        "vote": vote,
        "reveal": {
            "A": {
                "model_label": match["A"]["res"]["model_label"],
                "elapsed_sec": match["A"]["res"]["elapsed_sec"],
                "estimated_inr": match["A"]["res"]["estimated_inr"],
                "warnings": match["A"]["res"].get("warnings") or [],
                "request_id": match["A"]["res"].get("request_id"),
            },
            "B": {
                "model_label": match["B"]["res"]["model_label"],
                "elapsed_sec": match["B"]["res"]["elapsed_sec"],
                "estimated_inr": match["B"]["res"]["estimated_inr"],
                "warnings": match["B"]["res"].get("warnings") or [],
                "request_id": match["B"]["res"].get("request_id"),
            },
        },
        "stats": service.telemetry.ab_stats(),
    }


@app.get("/api/lab/ab-stats")
async def lab_ab_stats() -> dict:
    return service.telemetry.ab_stats()


@app.post("/api/lab/fade-check")
async def lab_fade_check(req: FadeCheckRequest, request: Request) -> dict:
    """Compare sending combined text in 1 call vs separate 1-2 sentence beat calls."""
    _check_rate_limit(request)
    if not req.beats:
        raise HTTPException(status_code=400, detail="Need at least 1 beat.")
    first = req.beats[0]
    lang = str(first.get("language_code") or "en-IN")
    speaker = str(first.get("voice_id") or "aparna_en_companion")
    combined_raw = " ".join(str(b.get("text") or "").strip() for b in req.beats[:4]).strip()
    combined = combined_raw[:490]

    one_shot_task = service.generate_tts_rest(
        text=combined,
        language_code=lang,
        speaker=speaker,
        use_latest=True,
        sample_rate=22050,
        codec="wav",
    )
    split_tasks = [
        service.generate_tts_rest(
            text=str(b.get("text") or "")[:490],
            language_code=lang,
            speaker=speaker,
            use_latest=True,
            sample_rate=22050,
            codec="wav",
        )
        for b in req.beats[:4]
    ]
    all_res = await asyncio.gather(one_shot_task, *split_tasks)
    one_shot = all_res[0]
    splits = [r for r in all_res[1:] if r.get("ok")]

    stitched = None
    if splits:
        stitched = service.stitch_scene([{"filename": r["filename"], "pause_ms": 260} for r in splits])

    return {
        "combined_chars": len(combined),
        "one_shot": one_shot,
        "split_stitched": stitched,
        "split_count": len(splits),
    }


@app.post("/api/lab/persona-clash")
async def lab_persona_clash(req: PersonaClashRequest, request: Request) -> dict:
    _check_rate_limit(request)
    if not req.text.strip():
        raise HTTPException(status_code=400, detail="Text cannot be empty.")
    default_trio = (
        ["mukul_hi_suspense", "simran_hi_news_breaking", "roopa_hi_recovery"]
        if req.language_code == "hi-IN"
        else ["rustom_en_suspense", "ashwin_en_sports_energetic", "rohan_en_recovery"]
    )
    speakers = (req.speakers or default_trio)[:3]
    sem = asyncio.Semaphore(3)

    async def _run(sp: str) -> dict:
        async with sem:
            res = await service.generate_tts_rest(
                text=req.text[:480],
                language_code=req.language_code,
                speaker=sp,
                use_latest=True,
                sample_rate=22050,
                codec="wav",
            )
            meta = next((v for v in VOICE_ARCHETYPES if v["id"] == sp), {"name": sp, "category": "Voice"})
            return {"speaker": sp, "name": meta["name"], "category": meta["category"], **res}

    items = await asyncio.gather(*[_run(sp) for sp in speakers])
    return {"items": items}


@app.post("/api/lab/roundtrip-audit")
async def lab_roundtrip_audit(req: AuditRequest, request: Request) -> dict:
    _check_rate_limit(request)
    try:
        return await service.audit_clip_async(req.filename, req.intended_text, req.language_code)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.get("/api/telemetry")
async def get_telemetry() -> dict:
    return {
        "summary": service.telemetry.summary(),
        "entries": service.telemetry.list_entries()[:100],
    }


@app.get("/api/feedback-export")
async def feedback_export() -> PlainTextResponse:
    return PlainTextResponse(
        content=service.build_feedback_markdown(),
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="directors-cut-beta-feedback.md"'},
    )


@app.get("/api/audio/{filename}")
async def get_audio(filename: str) -> FileResponse:
    safe_name = Path(filename).name
    path = STUDIO_DIR / safe_name
    if not path.exists():
        raise HTTPException(status_code=404, detail="Audio clip not found.")
    media = "audio/wav" if safe_name.endswith(".wav") else "audio/mpeg"
    return FileResponse(path, media_type=media, filename=safe_name)


# Serve built frontend bundle when available (single-service deploy).
FRONTEND_DIST = BASE_DIR / "frontend" / "dist"
if FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    @app.api_route("/{full_path:path}", methods=["GET", "HEAD"])
    async def serve_spa(full_path: str) -> FileResponse:
        candidate = FRONTEND_DIST / full_path
        if full_path and candidate.exists() and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(FRONTEND_DIST / "index.html")
