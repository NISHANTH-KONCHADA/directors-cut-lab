"""Service layer wrapping Sarvam APIs with telemetry and strict secret redaction."""

from __future__ import annotations

import asyncio
import base64
import json
import os
import re
import threading
import time
import uuid
from collections import deque
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx
from sarvamai import SarvamAI

from .audio_utils import stitch_wav_clips, wav_duration_seconds
from .catalog import (
    DURATIONS,
    EMOTION_ARCS,
    FLASH_TTS_LABEL,
    FORMATS,
    LANGUAGES,
    LATEST_TTS_LABEL,
    OBSERVED_RATES,
    VOICE_ARCHETYPES,
)
from .rules import (
    ALLOWED_EMOTION_TAGS,
    ALLOWED_SOUND_TAGS,
    clean_text_for_tts,
    compose_beat_text,
    roundtrip_audit,
    sanitize_secret,
    split_into_safe_chunks,
    strip_tags,
    validate_beat_text,
)

BASE_DIR = Path(__file__).resolve().parent.parent
STUDIO_DIR = BASE_DIR / "outputs" / "studio"
TELEMETRY_PATH = BASE_DIR / "outputs" / "telemetry.jsonl"
AB_PATH = BASE_DIR / "outputs" / "ab_votes.json"
REST_TTS_URL = "https://api.sarvam.ai/text-to-speech"
STREAM_TTS_URL = "https://api.sarvam.ai/text-to-speech/stream"

VALID_VOICE_IDS = {v["id"] for v in VOICE_ARCHETYPES}
VOICE_BY_ID = {v["id"]: v for v in VOICE_ARCHETYPES}
FORMAT_BY_ID = {f["id"]: f for f in FORMATS}
DURATION_BY_ID = {d["id"]: d for d in DURATIONS}
LANG_BY_CODE = {l["code"]: l for l in LANGUAGES}
ARC_BY_ID = {a["id"]: a for a in EMOTION_ARCS}


def load_dotenv(path: Path) -> None:
    if not path.exists():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k = k.strip()
        v = v.strip().strip('"').strip("'")
        if k and k not in os.environ:
            os.environ[k] = v


class TelemetryStore:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._entries: deque[dict] = deque(maxlen=250)
        self._ab_matches: dict[str, dict] = {}
        self._ab_votes: list[dict] = []
        STUDIO_DIR.mkdir(parents=True, exist_ok=True)
        self._load_existing()

    def _load_existing(self) -> None:
        if TELEMETRY_PATH.exists():
            try:
                for line in TELEMETRY_PATH.read_text(encoding="utf-8").splitlines()[-200:]:
                    if line.strip():
                        self._entries.append(json.loads(line))
            except Exception:
                pass
        if AB_PATH.exists():
            try:
                self._ab_votes = json.loads(AB_PATH.read_text(encoding="utf-8"))
            except Exception:
                self._ab_votes = []

    def record(self, entry: dict) -> dict:
        entry = {
            "id": uuid.uuid4().hex[:10],
            "timestamp": datetime.now(timezone.utc).isoformat(),
            **entry,
        }
        with self._lock:
            self._entries.append(entry)
            TELEMETRY_PATH.parent.mkdir(parents=True, exist_ok=True)
            with TELEMETRY_PATH.open("a", encoding="utf-8") as f:
                f.write(json.dumps(entry, ensure_ascii=False) + "\n")
        return entry

    def list_entries(self) -> list[dict]:
        with self._lock:
            return list(reversed(self._entries))

    def summary(self) -> dict:
        items = self.list_entries()
        total = len(items)
        ok_count = sum(1 for x in items if x.get("ok"))
        warn_count = sum(len(x.get("warnings") or []) for x in items)
        est_spend = round(sum(float(x.get("estimated_inr") or 0.0) for x in items), 3)
        latencies = [float(x["elapsed_sec"]) for x in items if x.get("elapsed_sec") is not None]
        avg_latency = round(sum(latencies) / len(latencies), 2) if latencies else 0.0
        errors_by_status: dict[str, int] = {}
        for x in items:
            if not x.get("ok"):
                key = str(x.get("status") or "ERR")
                errors_by_status[key] = errors_by_status.get(key, 0) + 1
        return {
            "total_requests": total,
            "ok_requests": ok_count,
            "error_requests": total - ok_count,
            "warnings_count": warn_count,
            "avg_latency_sec": avg_latency,
            "estimated_inr": est_spend,
            "errors_by_status": errors_by_status,
        }

    def save_ab_match(self, match_id: str, payload: dict) -> None:
        with self._lock:
            self._ab_matches[match_id] = payload

    def get_ab_match(self, match_id: str) -> dict | None:
        with self._lock:
            return self._ab_matches.get(match_id)

    def record_ab_vote(self, vote: dict) -> dict:
        with self._lock:
            self._ab_votes.append(vote)
            AB_PATH.parent.mkdir(parents=True, exist_ok=True)
            AB_PATH.write_text(json.dumps(self._ab_votes, indent=2, ensure_ascii=False), encoding="utf-8")
        return vote

    def ab_stats(self) -> dict:
        with self._lock:
            votes = list(self._ab_votes)
        latest_wins = sum(1 for v in votes if v.get("winner_key") == "latest")
        flash_wins = sum(1 for v in votes if v.get("winner_key") == "flash")
        ties = sum(1 for v in votes if v.get("winner_key") == "tie")
        return {
            "total_votes": len(votes),
            "latest_wins": latest_wins,
            "flash_wins": flash_wins,
            "ties": ties,
            "recent": list(reversed(votes[-15:])),
        }


class SarvamService:
    def __init__(self) -> None:
        load_dotenv(BASE_DIR / ".env")
        self.telemetry = TelemetryStore()
        STUDIO_DIR.mkdir(parents=True, exist_ok=True)

    @property
    def api_key(self) -> str:
        return os.environ.get("SARVAM_API_KEY", "").strip()

    @property
    def beta_model_id(self) -> str:
        return os.environ.get("BETA_TTS_MODEL_ID", "").strip()

    @property
    def secrets(self) -> list[str]:
        return [s for s in (self.api_key, self.beta_model_id) if s]

    def status(self) -> dict:
        return {
            "api_key_configured": bool(self.api_key),
            "latest_tts_configured": bool(self.beta_model_id),
        }

    def _client(self, timeout: float = 90.0) -> SarvamAI:
        if not self.api_key:
            raise RuntimeError("SARVAM_API_KEY is not configured in .env")
        return SarvamAI(api_subscription_key=self.api_key, timeout=timeout)

    def _pick_default_voice(self, format_id: str, lang_code: str, index: int = 0) -> str:
        lang_voices = [v["id"] for v in VOICE_ARCHETYPES if v["lang"] == lang_code]
        if format_id == "ad" and lang_code == "en-IN":
            pool = ["varun_en_ads", "ojas_en_social", "aparna_en_companion"]
        elif format_id == "ad" and lang_code == "hi-IN":
            pool = ["ishita_hi_ads_informal", "shubh_hi_ads", "ritu_hi_social_lively"]
        elif format_id == "document_drama" and lang_code == "hi-IN":
            pool = ["roopa_hi_recovery", "mukul_hi_suspense", "anand_hi_documentary"]
        elif format_id == "document_drama" and lang_code == "en-IN":
            pool = ["rustom_en_suspense", "rohan_en_recovery", "girish_en_documentary"]
        elif lang_voices:
            pool = lang_voices
        else:
            pool = FORMAT_BY_ID.get(format_id, FORMATS[0])["default_voices"]
        return pool[index % len(pool)]

    def _safe_voice(self, voice_id: str | None, format_id: str, lang_code: str, index: int = 0) -> str:
        if voice_id and voice_id in VALID_VOICE_IDS:
            return voice_id
        return self._pick_default_voice(format_id, lang_code, index)

    def _extract_json(self, raw: str) -> dict:
        text = (raw or "").strip()
        if text.startswith("```"):
            text = re.sub(r"^```(?:json)?\s*", "", text)
            text = re.sub(r"\s*```$", "", text)
        start = text.find("{")
        end = text.rfind("}")
        if start != -1 and end != -1 and end > start:
            text = text[start : end + 1]
        return json.loads(text)

    async def identify_language(self, text: str) -> dict:
        t0 = time.perf_counter()
        try:
            client = self._client(timeout=30.0)
            resp = await asyncio.to_thread(client.text.identify_language, input=text[:500])
            elapsed = round(time.perf_counter() - t0, 2)
            lang_code = getattr(resp, "language_code", None)
            self.telemetry.record(
                {
                    "product": "Language ID",
                    "endpoint": "text.identify_language",
                    "status": 200,
                    "ok": True,
                    "elapsed_sec": elapsed,
                    "chars": min(len(text), 500),
                    "estimated_inr": 0.0,
                    "request_id": getattr(resp, "request_id", None),
                    "warnings": [],
                }
            )
            return {"language_code": lang_code, "script_code": getattr(resp, "script_code", None)}
        except Exception as e:
            elapsed = round(time.perf_counter() - t0, 2)
            err = sanitize_secret(str(e), self.secrets)
            self.telemetry.record(
                {
                    "product": "Language ID",
                    "endpoint": "text.identify_language",
                    "status": None,
                    "ok": False,
                    "elapsed_sec": elapsed,
                    "chars": min(len(text), 500),
                    "estimated_inr": 0.0,
                    "error": err[:300],
                    "warnings": [],
                }
            )
            return {"language_code": None, "error": err[:200]}

    async def transliterate_text(self, text: str, target_lang: str, source_lang: str = "auto") -> dict:
        t0 = time.perf_counter()
        try:
            client = self._client(timeout=30.0)
            resp = await asyncio.to_thread(
                client.text.transliterate,
                input=text[:1000],
                source_language_code=source_lang,
                target_language_code=target_lang,
                spoken_form=True,
            )
            elapsed = round(time.perf_counter() - t0, 2)
            out = getattr(resp, "transliterated_text", text)
            self.telemetry.record(
                {
                    "product": "Transliteration",
                    "endpoint": "text.transliterate",
                    "status": 200,
                    "ok": True,
                    "elapsed_sec": elapsed,
                    "chars": min(len(text), 1000),
                    "estimated_inr": 0.0,
                    "request_id": getattr(resp, "request_id", None),
                    "warnings": [],
                }
            )
            return {"text": out, "ok": True}
        except Exception as e:
            elapsed = round(time.perf_counter() - t0, 2)
            err = sanitize_secret(str(e), self.secrets)
            self.telemetry.record(
                {
                    "product": "Transliteration",
                    "endpoint": "text.transliterate",
                    "status": None,
                    "ok": False,
                    "elapsed_sec": elapsed,
                    "chars": min(len(text), 1000),
                    "estimated_inr": 0.0,
                    "error": err[:300],
                    "warnings": [],
                }
            )
            return {"text": text, "ok": False, "error": err[:200]}

    async def translate_text(
        self,
        text: str,
        source_lang: str,
        target_lang: str,
        mode: str = "modern-colloquial",
    ) -> dict:
        t0 = time.perf_counter()
        try:
            client = self._client(timeout=45.0)
            resp = await asyncio.to_thread(
                client.text.translate,
                input=text[:1000],
                source_language_code=source_lang,
                target_language_code=target_lang,
                model="mayura:v1",
                mode=mode,
                output_script="fully-native",
            )
            elapsed = round(time.perf_counter() - t0, 2)
            translated = getattr(resp, "translated_text", text)
            est = round((len(text) / 10000.0) * 20.0, 4)
            self.telemetry.record(
                {
                    "product": "Mayura",
                    "endpoint": "text.translate",
                    "status": 200,
                    "ok": True,
                    "elapsed_sec": elapsed,
                    "chars": len(text),
                    "estimated_inr": est,
                    "request_id": getattr(resp, "request_id", None),
                    "warnings": [],
                }
            )
            return {"text": translated, "ok": True}
        except Exception as e:
            elapsed = round(time.perf_counter() - t0, 2)
            err = sanitize_secret(str(e), self.secrets)
            self.telemetry.record(
                {
                    "product": "Mayura",
                    "endpoint": "text.translate",
                    "status": None,
                    "ok": False,
                    "elapsed_sec": elapsed,
                    "chars": len(text),
                    "estimated_inr": 0.0,
                    "error": err[:300],
                    "warnings": [],
                }
            )
            return {"text": text, "ok": False, "error": err[:200]}

    async def direct_script(
        self,
        user_input: str,
        format_id: str = "ad",
        duration_id: str = "30s",
        language_code: str = "en-IN",
        cast_count: int = 2,
        arc_id: str = "auto",
        doc_context: str = "",
        preferred_voices: list[str] | None = None,
    ) -> dict:
        fmt = FORMAT_BY_ID.get(format_id, FORMATS[0])
        dur = DURATION_BY_ID.get(duration_id, DURATIONS[1])
        lang = LANG_BY_CODE.get(language_code, LANG_BY_CODE["en-IN"])
        arc = ARC_BY_ID.get(arc_id, EMOTION_ARCS[0])
        cast_count = max(1, min(4, int(cast_count or 2)))
        valid_preferred = [v for v in (preferred_voices or []) if v in VALID_VOICE_IDS][:cast_count]
        is_full_script = duration_id == "full"

        # Pick balanced male/female curated voice options so the LLM matches character gender cleanly.
        voice_menu = [
            f"{v['id']} ({v.get('gender', 'neutral')}, {v['category']}, {v['lang']}, {v['style']})"
            for v in VOICE_ARCHETYPES
            if v["lang"] in (language_code, "en-IN", "hi-IN")
        ][:22]
        # Ensure regional narration voices for target language always appear.
        for v in VOICE_ARCHETYPES:
            if v["lang"] == language_code:
                line = f"{v['id']} ({v.get('gender', 'neutral')}, {v['category']}, {v['lang']}, {v['style']})"
                if line not in voice_menu:
                    voice_menu.insert(0, line)

        # Ensure any user-chosen preferred voices always appear at the top of the menu.
        for pv in reversed(valid_preferred):
            vobj = VOICE_BY_ID[pv]
            line = f"{vobj['id']} ({vobj.get('gender', 'neutral')}, {vobj['category']}, {vobj['lang']}, {vobj['style']})"
            if line not in voice_menu:
                voice_menu.insert(0, line)

        preferred_note = (
            f"USER-CHOSEN CAST (MANDATORY — assign these exact voice_ids to the main characters in order): "
            f"{', '.join(valid_preferred)}\n"
            if valid_preferred
            else ""
        )
        faithful_note = (
            "FAITHFUL FULL-SCRIPT MODE: Preserve EVERY dialogue line from the input in exact order without summarizing or dropping turns. "
            "Convert action cues like 'laughs', 'sighs', 'whispers', or 'shouts' into inline emotion/sound tags.\n"
            if is_full_script
            else ""
        )

        system_prompt = (
            "You are an expert Indian-language audio drama and ad director. "
            "Convert the user's idea, rough script, or document text into a crisp, performable beat sheet "
            "for an expressive TTS model. Return ONLY a raw JSON object (no markdown fences, no commentary) with:\n"
            "- title: short catchy scene title (never placeholder dots)\n"
            "- logline: one concise creative summary line\n"
            "- beats: array of beat objects, each with:\n"
            "  - speaker_name: short natural human character or role name (e.g., Arjun, Priya, Host — NEVER copy voice_id)\n"
            "  - voice_id: exact ID copied verbatim from the allowed voices list\n"
            "  - emotion: one of happy, sad, angry, fear, confused, lust, whisper, shout\n"
            "  - sounds: JSON array of 0 to 2 uppercase strings from LAUGH, CRY, SIGH, COUGH\n"
            "  - text: complete performable spoken dialogue (never empty, never just dots) starting with <emotion> tag and optional [SOUND] cue\n"
            "  - pace: decimal float between 0.8 and 1.3 (default 1.0)\n"
            "  - pitch: decimal float between -0.25 and 0.25 (default 0.0)\n"
            "  - loudness: decimal float between 0.8 and 1.4 (default 1.0)\n"
            "  - pause_ms: integer between 150 and 900 (default 350)\n"
            "  - gloss: short English translation/meaning of the line\n\n"
            "STRICT PERFORMANCE RULES:\n"
            "1. Only use these 12 English tags: <happy> <sad> <angry> <fear> <confused> <lust> <whisper> <shout> "
            "and [LAUGH] [CRY] [SIGH] [COUGH]. Never close sound tags. Never use SSML, HTML, Markdown, or (stage directions).\n"
            "2. Max 1 emotion tag + 0-2 sound tags per beat. Put the emotion tag BEFORE the sentence.\n"
            "3. Write spoken lines in the TARGET language's NATIVE script. NEVER romanise Indic words.\n"
            "4. Spell out ALL numbers, prices, and dates as spoken words in the target language.\n"
            "5. Make words FEEL the emotion: natural spoken phrasing, short sentences, pauses, '!' energy, commas.\n"
            "6. Keep EACH beat text strictly <= 260 characters (tags included), 1-2 short sentences.\n"
            "7. For Odia (od-IN) or Malayalam (ml-IN), pick any allowed voice ID from the list.\n"
            "8. Match character GENDER to the voice's gender (male character -> male voice, female -> female voice). "
            "Keep the EXACT SAME voice_id for the same speaker_name on every beat they speak!"
        )

        combined_source = user_input.strip()
        if doc_context.strip():
            combined_source = (
                f"USER DIRECTION:\n{combined_source or 'Turn this document into an unforgettable performed audio piece.'}\n\n"
                f"EXTRACTED DOCUMENT TEXT:\n{doc_context.strip()[:4500]}"
            )

        user_prompt = (
            f"Format: {fmt['label']} ({fmt['desc']})\n"
            f"Target duration: {dur['label']} (~{dur['beats']} beats, ~{dur['words']} spoken words total)\n"
            f"Language: {lang['name']} ({language_code}, native script required)\n"
            f"Characters/voices: {cast_count} (pick {cast_count} DISTINCT voice_ids from the list below when possible)\n"
            f"Emotion arc: {arc['label']}\n"
            f"{preferred_note}"
            f"{faithful_note}\n"
            f"Allowed voices (pick ONLY from these exact IDs):\n- " + "\n- ".join(voice_menu) + "\n\n"
            f"INPUT:\n{combined_source}"
        )

        detected = await self.identify_language(combined_source[:400])

        t0 = time.perf_counter()
        data: dict = {}
        last_err: Exception | None = None
        model_attempts = [
            ("sarvam-105b-conversations", {"max_tokens": 5500 if is_full_script else 2200}),
            ("sarvam-105b", {"reasoning_effort": "low", "max_tokens": 8000 if is_full_script else 6000}),
        ]
        try:
            client = self._client(timeout=60.0)
            for model_name, extra in model_attempts:
                try:
                    resp = await asyncio.to_thread(
                        client.chat.completions,
                        model=model_name,
                        messages=[
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_prompt},
                        ],
                        temperature=0.7,
                        **extra,
                    )
                    content = resp.choices[0].message.content or ""
                    parsed = self._extract_json(content)
                    if not isinstance(parsed.get("beats"), list) or len(parsed["beats"]) == 0:
                        raise ValueError("Model returned empty beats list.")
                    data = parsed
                    elapsed = round(time.perf_counter() - t0, 2)
                    self.telemetry.record(
                        {
                            "product": "Sarvam 105B" if model_name == "sarvam-105b" else "Sarvam 105B Conversations",
                            "endpoint": "chat.completions",
                            "status": 200,
                            "ok": True,
                            "elapsed_sec": elapsed,
                            "chars": len(user_prompt) + len(content),
                            "estimated_inr": 0.0,
                            "request_id": getattr(resp, "id", None),
                            "warnings": [],
                        }
                    )
                    break
                except Exception as inner_err:
                    last_err = inner_err
            if not data:
                raise last_err or RuntimeError("Empty response from script director.")
        except Exception as e:
            elapsed = round(time.perf_counter() - t0, 2)
            err = sanitize_secret(str(e), self.secrets)
            self.telemetry.record(
                {
                    "product": "Sarvam 105B",
                    "endpoint": "chat.completions",
                    "status": None,
                    "ok": False,
                    "elapsed_sec": elapsed,
                    "chars": len(user_prompt),
                    "estimated_inr": 0.0,
                    "error": err[:400],
                    "warnings": [],
                }
            )
            raise RuntimeError(f"Script directing failed: {err}") from e

        def _safe_float(val: Any, default: float, lo: float, hi: float) -> float:
            try:
                num = float(val)
            except (TypeError, ValueError):
                return default
            if num < lo or num > hi:
                return default
            return round(num, 2)

        def _safe_int(val: Any, default: int, lo: int, hi: int) -> int:
            try:
                num = int(float(val))
            except (TypeError, ValueError):
                return default
            return max(lo, min(hi, num))

        raw_beats = data.get("beats") or []
        beats: list[dict] = []
        character_voice_lock: dict[str, str] = {}
        max_beats = 40 if is_full_script else 12
        for idx, b in enumerate(raw_beats[:max_beats]):
            if not isinstance(b, dict):
                continue
            emotion = str(b.get("emotion") or "happy").lower().strip("<> ")
            if emotion not in ALLOWED_EMOTION_TAGS:
                emotion = "happy"
            raw_sounds = b.get("sounds") or []
            if isinstance(raw_sounds, str):
                raw_sounds = [s.strip() for s in re.split(r"[,;\s]+", raw_sounds) if s.strip()]
            sounds = [
                str(s).upper().strip("[] ")
                for s in raw_sounds
                if str(s).upper().strip("[] ") in ALLOWED_SOUND_TAGS
            ][:2]
            raw_text = clean_text_for_tts(str(b.get("text") or ""))
            # Guard against empty/placeholder beats
            spoken_only = strip_tags(raw_text).strip(".… ")
            if len(spoken_only) < 2:
                continue
            composed = compose_beat_text(raw_text, emotion=emotion, sounds=sounds)
            voice_id = self._safe_voice(b.get("voice_id"), format_id, language_code, idx)
            pace = _safe_float(b.get("pace"), 1.0, 0.5, 2.0)
            pitch = _safe_float(b.get("pitch"), 0.0, -0.5, 0.5)
            loudness = _safe_float(b.get("loudness"), 1.0, 0.1, 2.5)
            pause_ms = _safe_int(b.get("pause_ms"), 320, 0, 2000)

            # Auto-split any beat > 460 chars so it always fits safely inside the 500-char hard limit.
            chunks = split_into_safe_chunks(composed, emotion=emotion, max_chars=460)
            raw_speaker = str(b.get("speaker_name") or "").strip(". ")
            if not raw_speaker or "_" in raw_speaker:
                raw_speaker = VOICE_BY_ID[voice_id]["name"]
            # Enforce consistent voice_id per character across the entire scene!
            speaker_key = raw_speaker.lower()
            if speaker_key in character_voice_lock:
                voice_id = character_voice_lock[speaker_key]
            else:
                if valid_preferred and len(character_voice_lock) < len(valid_preferred):
                    voice_id = valid_preferred[len(character_voice_lock)]
                character_voice_lock[speaker_key] = voice_id
            for c_idx, chunk in enumerate(chunks):
                beat_id = f"b{idx + 1}" if c_idx == 0 else f"b{idx + 1}_{c_idx + 1}"
                beats.append(
                    {
                        "id": beat_id,
                        "speaker_name": raw_speaker,
                        "voice_id": voice_id,
                        "language_code": language_code,
                        "emotion": emotion,
                        "sounds": sounds if c_idx == 0 else [],
                        "text": chunk,
                        "pace": pace,
                        "pitch": pitch,
                        "loudness": loudness,
                        "pause_ms": pause_ms,
                        "gloss": str(b.get("gloss") or "").strip(),
                        "issues": validate_beat_text(chunk),
                    }
                )

        if not beats:
            raise RuntimeError("The script director returned empty placeholder lines. Please try again.")

        title = str(data.get("title") or "").strip()
        if not title or title.strip(". ") == "":
            title = "Untitled Scene"
        logline = str(data.get("logline") or "").strip()
        if logline.strip(". ") == "":
            logline = ""

        return {
            "title": title,
            "logline": logline,
            "language_code": language_code,
            "detected_source_language": detected.get("language_code"),
            "format": format_id,
            "duration": duration_id,
            "beats": beats,
        }

    async def translate_beats(
        self,
        beats: list[dict],
        target_language: str,
        register: str = "modern-colloquial",
    ) -> list[dict]:
        sem = asyncio.Semaphore(3)

        async def _one(idx: int, b: dict) -> dict:
            async with sem:
                src_lang = b.get("language_code") or "en-IN"
                plain = strip_tags(b.get("text") or "")
                emotion = str(b.get("emotion") or "")
                sounds = b.get("sounds") or []
                if src_lang == target_language or not plain:
                    translated_plain = plain
                else:
                    res = await self.translate_text(plain, source_lang=src_lang, target_lang=target_language, mode=register)
                    translated_plain = res.get("text") or plain
                new_text = compose_beat_text(translated_plain, emotion=emotion, sounds=sounds)
                # Prefer a native narration/archetype voice if current voice language differs and target has one.
                cur_voice = b.get("voice_id")
                if VOICE_BY_ID.get(cur_voice, {}).get("lang") != target_language:
                    new_voice = self._pick_default_voice("short_film", target_language, idx)
                else:
                    new_voice = cur_voice
                return {
                    **b,
                    "language_code": target_language,
                    "voice_id": new_voice,
                    "text": new_text,
                    "issues": validate_beat_text(new_text),
                }

        return await asyncio.gather(*[_one(i, b) for i, b in enumerate(beats)])

    async def generate_tts_rest(
        self,
        text: str,
        language_code: str,
        speaker: str,
        use_latest: bool = True,
        pace: float = 1.0,
        pitch: float = 0.0,
        loudness: float = 1.0,
        sample_rate: int = 22050,
        codec: str = "wav",
        timeout: float = 90.0,
    ) -> dict:
        if not self.api_key:
            raise RuntimeError("SARVAM_API_KEY is not configured in .env")
        if use_latest and not self.beta_model_id:
            raise RuntimeError("BETA_TTS_MODEL_ID is not configured in .env")

        model_id = self.beta_model_id if use_latest else "bulbul:v4-flash"
        product_label = LATEST_TTS_LABEL if use_latest else FLASH_TTS_LABEL
        rate_key = "latest_tts_per_1k_chars" if use_latest else "flash_tts_per_1k_chars"

        clean_input = text if use_latest else strip_tags(text)
        payload = {
            "text": clean_input,
            "language_code": language_code,
            "model": model_id,
            "speaker": speaker,
            "pace": max(0.5, min(2.0, float(pace))),
            "pitch": max(-0.5, min(0.5, float(pitch))),
            "loudness": max(0.1, min(2.5, float(loudness))),
            "speech_sample_rate": int(sample_rate),
            "output_audio_codec": codec,
        }
        headers = {
            "api-subscription-key": self.api_key,
            "Content-Type": "application/json; charset=utf-8",
        }

        retry_after_seen: str | None = None
        last_result: dict = {}

        for attempt in range(2):
            t0 = time.perf_counter()
            try:
                async with httpx.AsyncClient(timeout=timeout) as client:
                    resp = await client.post(REST_TTS_URL, json=payload, headers=headers)
                elapsed = round(time.perf_counter() - t0, 2)

                if resp.status_code == 200:
                    body = resp.json()
                    audio_b64 = (body.get("audios") or [""])[0]
                    audio_bytes = base64.b64decode(audio_b64) if audio_b64 else b""
                    filename = f"{uuid.uuid4().hex[:12]}.{codec}"
                    out_path = STUDIO_DIR / filename
                    out_path.write_bytes(audio_bytes)
                    warnings = [sanitize_secret(str(w), self.secrets) for w in (body.get("warnings") or [])]
                    est_inr = round((len(clean_input) / 1000.0) * OBSERVED_RATES[rate_key], 4)
                    dur_sec = wav_duration_seconds(audio_bytes) if codec == "wav" and audio_bytes else None

                    tel = self.telemetry.record(
                        {
                            "product": product_label,
                            "endpoint": "POST /text-to-speech",
                            "status": 200,
                            "ok": True,
                            "elapsed_sec": elapsed,
                            "chars": len(clean_input),
                            "estimated_inr": est_inr,
                            "request_id": body.get("request_id"),
                            "warnings": warnings,
                            "retry_after": retry_after_seen,
                            "language_code": language_code,
                            "speaker": speaker,
                        }
                    )
                    return {
                        "ok": True,
                        "filename": filename,
                        "audio_url": f"/api/audio/{filename}",
                        "duration_sec": dur_sec,
                        "bytes": len(audio_bytes),
                        "elapsed_sec": elapsed,
                        "estimated_inr": est_inr,
                        "chars": len(clean_input),
                        "request_id": body.get("request_id"),
                        "warnings": warnings,
                        "status": 200,
                        "model_label": product_label,
                        "telemetry_id": tel["id"],
                    }

                retry_after = resp.headers.get("Retry-After")
                err_body = sanitize_secret(resp.text[:600], self.secrets)
                last_result = {
                    "ok": False,
                    "status": resp.status_code,
                    "elapsed_sec": elapsed,
                    "retry_after": retry_after,
                    "error": err_body,
                    "model_label": product_label,
                }
                if resp.status_code in (429, 503, 504) and attempt == 0:
                    retry_after_seen = retry_after
                    wait_s = min(4.0, float(retry_after)) if retry_after and retry_after.isdigit() else 1.5
                    await asyncio.sleep(wait_s)
                    continue

                self.telemetry.record(
                    {
                        "product": product_label,
                        "endpoint": "POST /text-to-speech",
                        "status": resp.status_code,
                        "ok": False,
                        "elapsed_sec": elapsed,
                        "chars": len(clean_input),
                        "estimated_inr": 0.0,
                        "retry_after": retry_after,
                        "warnings": [],
                        "error": err_body[:300],
                        "language_code": language_code,
                        "speaker": speaker,
                    }
                )
                return last_result

            except Exception as e:
                elapsed = round(time.perf_counter() - t0, 2)
                err = sanitize_secret(str(e), self.secrets)
                self.telemetry.record(
                    {
                        "product": product_label,
                        "endpoint": "POST /text-to-speech",
                        "status": None,
                        "ok": False,
                        "elapsed_sec": elapsed,
                        "chars": len(clean_input),
                        "estimated_inr": 0.0,
                        "warnings": [],
                        "error": err[:300],
                        "language_code": language_code,
                        "speaker": speaker,
                    }
                )
                return {
                    "ok": False,
                    "status": None,
                    "elapsed_sec": elapsed,
                    "error": err,
                    "model_label": product_label,
                }

        return last_result

    async def transcribe_audio_file(self, audio_path: Path, language_code: str = "unknown", mode: str = "codemix") -> dict:
        t0 = time.perf_counter()
        try:
            client = self._client(timeout=60.0)
            audio_bytes = audio_path.read_bytes()
            suffix = audio_path.suffix.lower() or ".wav"
            mime = "audio/wav" if suffix == ".wav" else "audio/mpeg" if suffix == ".mp3" else "audio/webm"
            resp = await asyncio.to_thread(
                client.speech_to_text.transcribe,
                file=(audio_path.name, audio_bytes, mime),
                model="saaras:v4",
                mode=mode,
                language_code=language_code or "unknown",
            )
            elapsed = round(time.perf_counter() - t0, 2)
            transcript = getattr(resp, "transcript", "") or ""
            est = round(max(0.05, elapsed / 60.0) * OBSERVED_RATES["stt_per_min"], 4)
            self.telemetry.record(
                {
                    "product": "Saaras v4",
                    "endpoint": "speech_to_text.transcribe",
                    "status": 200,
                    "ok": True,
                    "elapsed_sec": elapsed,
                    "chars": len(transcript),
                    "estimated_inr": est,
                    "request_id": getattr(resp, "request_id", None),
                    "warnings": [],
                }
            )
            return {
                "ok": True,
                "transcript": transcript,
                "language_code": getattr(resp, "language_code", None),
                "elapsed_sec": elapsed,
            }
        except Exception as e:
            elapsed = round(time.perf_counter() - t0, 2)
            err = sanitize_secret(str(e), self.secrets)
            self.telemetry.record(
                {
                    "product": "Saaras v4",
                    "endpoint": "speech_to_text.transcribe",
                    "status": None,
                    "ok": False,
                    "elapsed_sec": elapsed,
                    "estimated_inr": 0.0,
                    "warnings": [],
                    "error": err[:300],
                }
            )
            return {"ok": False, "error": err}

    async def parse_document_bytes(self, filename: str, content: bytes, content_type: str = "") -> dict:
        lower = filename.lower()
        if lower.endswith((".txt", ".md", ".csv", ".json")):
            text = content.decode("utf-8", errors="replace")
            return {"ok": True, "text": text[:8000], "source": "text_file"}

        t0 = time.perf_counter()
        try:
            client = self._client(timeout=60.0)
            mime = content_type or ("application/pdf" if lower.endswith(".pdf") else "image/png")
            job = await asyncio.to_thread(
                client.doc_ai.parse,
                file=[(filename, content, mime)],
                output_format="md",
                content_type="mixed",
            )
            job_id = getattr(job, "job_id", None)
            if not job_id:
                raise RuntimeError("Doc AI did not return a job_id.")

            # Poll up to ~30s for quick demo images/PDFs
            status_val = ""
            for _ in range(15):
                await asyncio.sleep(2.0)
                st = await asyncio.to_thread(client.doc_ai.get_status, job_id=job_id)
                status_val = str(getattr(st, "status", "") or getattr(st, "state", "")).lower()
                if status_val in ("completed", "complete", "succeeded", "success", "done"):
                    break
                if status_val in ("failed", "error"):
                    raise RuntimeError(f"Doc AI job failed ({status_val}).")

            extracted = ""
            if status_val in ("completed", "complete", "succeeded", "success", "done"):
                results = await asyncio.to_thread(client.doc_ai.get_results, job_id=job_id)
                extracted = self._extract_doc_text(results)
            else:
                extracted = f"Document job {job_id} is still processing ({status_val}). Try again or paste key text."

            elapsed = round(time.perf_counter() - t0, 2)
            self.telemetry.record(
                {
                    "product": "Vision / Doc AI",
                    "endpoint": "doc_ai.parse",
                    "status": 200,
                    "ok": bool(status_val in ("completed", "complete", "succeeded", "success", "done")),
                    "elapsed_sec": elapsed,
                    "chars": len(extracted),
                    "estimated_inr": 0.5,
                    "request_id": str(job_id),
                    "warnings": [],
                }
            )
            return {
                "ok": bool(status_val in ("completed", "complete", "succeeded", "success", "done")),
                "text": extracted[:8000],
                "job_id": str(job_id),
                "source": "vision_doc_ai",
            }
        except Exception as e:
            elapsed = round(time.perf_counter() - t0, 2)
            err = sanitize_secret(str(e), self.secrets)
            self.telemetry.record(
                {
                    "product": "Vision / Doc AI",
                    "endpoint": "doc_ai.parse",
                    "status": None,
                    "ok": False,
                    "elapsed_sec": elapsed,
                    "estimated_inr": 0.0,
                    "warnings": [],
                    "error": err[:300],
                }
            )
            return {"ok": False, "error": err}

    def _extract_doc_text(self, results: Any) -> str:
        # Handle varied SDK response objects cleanly.
        if isinstance(results, str):
            return results
        for attr in ("content", "markdown", "text", "result", "results"):
            val = getattr(results, attr, None)
            if isinstance(val, str) and val.strip():
                return val
        try:
            dumped = results.model_dump() if hasattr(results, "model_dump") else results
            return json.dumps(dumped, ensure_ascii=False, indent=2)[:8000]
        except Exception:
            return str(results)[:8000]

    def stitch_scene(self, clips: list[dict]) -> dict:
        resolved: list[tuple[Path, int]] = []
        for c in clips:
            fname = Path(str(c.get("filename") or "")).name
            p = STUDIO_DIR / fname
            if not p.exists():
                raise FileNotFoundError(f"Audio clip missing: {fname}")
            pause_ms = max(0, min(2500, int(c.get("pause_ms") if c.get("pause_ms") is not None else 320)))
            resolved.append((p, pause_ms))

        out_name = f"scene_{uuid.uuid4().hex[:10]}.wav"
        out_path = STUDIO_DIR / out_name
        total_dur = stitch_wav_clips(resolved, out_path)
        return {
            "ok": True,
            "filename": out_name,
            "audio_url": f"/api/audio/{out_name}",
            "duration_sec": total_dur,
            "bytes": out_path.stat().st_size,
            "disclosure": "AI-generated voice output. Please disclose to listeners where it could be mistaken for a real person.",
        }

    def audit_clip(self, filename: str, intended_text: str, language_code: str) -> dict:
        # Sync wrapper placeholder — async variant below
        raise NotImplementedError

    async def audit_clip_async(self, filename: str, intended_text: str, language_code: str) -> dict:
        fname = Path(filename).name
        p = STUDIO_DIR / fname
        if not p.exists():
            raise FileNotFoundError(f"Audio clip not found: {fname}")
        stt = await self.transcribe_audio_file(p, language_code=language_code or "unknown", mode="transcribe")
        if not stt.get("ok"):
            return {"ok": False, "error": stt.get("error")}
        diff = roundtrip_audit(intended_text, stt.get("transcript") or "")
        return {
            "ok": True,
            "elapsed_sec": stt.get("elapsed_sec"),
            "detected_language": stt.get("language_code"),
            **diff,
        }

    def build_feedback_markdown(self) -> str:
        summary = self.telemetry.summary()
        ab = self.telemetry.ab_stats()
        entries = self.telemetry.list_entries()
        latest_entries = [x for x in entries if x.get("product") == LATEST_TTS_LABEL]
        warn_rows = [x for x in latest_entries if x.get("warnings")]
        err_rows = [x for x in entries if not x.get("ok")]

        lines = [
            "# Director's Cut Lab — Beta Feedback Report",
            "",
            f"*Generated: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}*",
            "",
            "> Confidentiality note: API keys and private model identifiers are redacted. "
            f"All references use \"{LATEST_TTS_LABEL}\".",
            "",
            "## Summary Metrics",
            f"- Total API requests logged: **{summary['total_requests']}** ({summary['ok_requests']} OK, {summary['error_requests']} errors)",
            f"- Average latency: **{summary['avg_latency_sec']}s**",
            f"- API warnings surfaced: **{summary['warnings_count']}**",
            f"- Estimated spend (observed rates): **₹{summary['estimated_inr']:.3f}**",
            f"- Blind A/B votes: **{ab['total_votes']}** ({LATEST_TTS_LABEL}: {ab['latest_wins']}, {FLASH_TTS_LABEL}: {ab['flash_wins']}, Tie: {ab['ties']})",
            "",
            "## Warnings Observed",
        ]
        if warn_rows:
            for r in warn_rows[:12]:
                lines.append(
                    f"- `{r.get('request_id') or 'no-id'}` ({r.get('language_code')} / `{r.get('speaker')}`): {'; '.join(r.get('warnings') or [])}"
                )
        else:
            lines.append("- None recorded in this session.")

        lines += ["", "## Errors / Retries Observed"]
        if err_rows:
            for r in err_rows[:12]:
                lines.append(
                    f"- **{r.get('product')}** HTTP `{r.get('status')}`: {r.get('error', '')[:160]}"
                )
        else:
            lines.append("- None recorded in this session.")

        lines += ["", "## Recent Sample Request IDs (for Sarvam support trace)"]
        for r in latest_entries[:8]:
            if r.get("request_id"):
                lines.append(
                    f"- `{r['request_id']}` — {r.get('language_code')} / `{r.get('speaker')}` · {r.get('elapsed_sec')}s · {r.get('chars')} chars"
                )

        return sanitize_secret("\n".join(lines), self.secrets)
