"""Script linter, chunker, round-trip diff, and redaction utilities."""

from __future__ import annotations

import re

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
ANY_TAG_RE = re.compile(r"<[^>]+>|\[[^\]]+\]")
SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?।])\s+")
WORD_RE = re.compile(r"[^\s.,!?;:\"'()\[\]{}<>/\\।—–-]+")

LEAKED_WORDS = {"yawn", "laugh", "cry", "sigh", "cough", "whispering", "shouting", "ssml"}


def sanitize_secret(value: str, secrets: list[str]) -> str:
    """Redact API keys and private model IDs from any outbound string."""
    text = str(value or "")
    for secret in secrets:
        if secret and len(secret) >= 4:
            text = text.replace(secret, "[REDACTED]")
    return text


def strip_tags(text: str) -> str:
    """Remove all emotion and sound tags to get pure spoken text."""
    cleaned = ANY_TAG_RE.sub(" ", text or "")
    return re.sub(r"\s+", " ", cleaned).strip()


def validate_beat_text(text: str) -> list[dict]:
    """Return structured validation warnings/errors for a single beat."""
    issues: list[dict] = []
    raw = text or ""

    if not raw.strip():
        issues.append({"level": "error", "message": "Beat text is empty."})
        return issues

    if len(raw) > 500:
        issues.append(
            {
                "level": "error",
                "message": f"{len(raw)}/500 chars — exceeds hard request limit (tags included).",
            }
        )
    elif len(raw) > 420:
        issues.append(
            {
                "level": "warn",
                "message": f"{len(raw)}/500 chars — long lines may lose emotional intensity.",
            }
        )

    if not strip_tags(raw):
        issues.append({"level": "error", "message": "Text has tags only and no spoken words."})

    emotion_count = 0
    for m in ANGLE_TAG_RE.finditer(raw):
        full = m.group(0)
        tag = m.group(1)
        if tag.lower() not in ALLOWED_EMOTION_TAGS:
            issues.append(
                {
                    "level": "warn",
                    "message": f"Unsupported tag {full} — may be auto-rewritten or spoken aloud.",
                }
            )
        else:
            if tag != tag.lower():
                issues.append({"level": "warn", "message": f"Use lowercase tag for {full}."})
            if not full.startswith("</"):
                emotion_count += 1

    sound_count = 0
    for m in SQUARE_TAG_RE.finditer(raw):
        full = m.group(0)
        tag = m.group(1)
        if full.startswith("[/"):
            issues.append(
                {
                    "level": "error",
                    "message": f"Closed sound tag {full} will be read aloud as words.",
                }
            )
        elif tag.upper() not in ALLOWED_SOUND_TAGS:
            issues.append(
                {
                    "level": "error",
                    "message": f"Unsupported sound tag {full} will be read aloud as words.",
                }
            )
        else:
            if tag != tag.upper():
                issues.append({"level": "warn", "message": f"Use uppercase tag for {full}."})
            sound_count += 1

    if emotion_count > 1:
        issues.append(
            {
                "level": "warn",
                "message": f"{emotion_count} emotion tags in one beat — keep to 1 per sentence for strongest delivery.",
            }
        )
    if sound_count > 2:
        issues.append(
            {
                "level": "warn",
                "message": f"{sound_count} sound tags — max 1–2 per sentence recommended.",
            }
        )

    if re.search(r"\((whisper|laugh|cry|sigh|cough|shout|angry|sad|happy|pause)[^)]*\)", raw, re.I):
        issues.append(
            {
                "level": "warn",
                "message": "Parenthetical stage direction detected — it will be spoken aloud.",
            }
        )

    if re.search(r"\b\d{1,2}/\d{1,2}(/\d{2,4})?\b", raw):
        issues.append(
            {
                "level": "info",
                "message": "Numeric date found — spell dates out (e.g., '3 November') for cleaner reading.",
            }
        )

    if re.search(r"[*_`#]", raw):
        issues.append(
            {
                "level": "warn",
                "message": "Markdown symbol detected — remove formatting characters before generating.",
            }
        )

    return issues


def clean_text_for_tts(text: str) -> str:
    """Clean disallowed markup while preserving only the 12 documented tags."""
    out = text or ""
    # Strip markdown emphasis/backticks
    out = re.sub(r"[*_`]+", "", out)
    # Remove any angle-bracket tag NOT in the 8 allowed emotion tags (e.g., </text>, <br>, SSML/HTML)
    def _keep_allowed_angle(match: re.Match[str]) -> str:
        tag = match.group(1)
        if tag.lower() in ALLOWED_EMOTION_TAGS:
            is_close = match.group(0).startswith("</")
            return f"</{tag.lower()}>" if is_close else f"<{tag.lower()}>"
        return ""
    out = ANGLE_TAG_RE.sub(_keep_allowed_angle, out)
    # Remove closed sound tags like [/LAUGH] and any unsupported [TAG]
    def _keep_allowed_square(match: re.Match[str]) -> str:
        full = match.group(0)
        tag = match.group(1)
        if full.startswith("[/"):
            return ""
        if tag.upper() in ALLOWED_SOUND_TAGS:
            return f"[{tag.upper()}]"
        return ""
    out = SQUARE_TAG_RE.sub(_keep_allowed_square, out)
    # Normalize stage directions like (whispering)
    out = re.sub(r"\((whispering|whisper|laughing|laughs|sighs|crying|coughing|shouting)\)", "", out, flags=re.I)
    # Deduplicate stray repeated opening emotion tags (e.g., "<angry> ... <angry>" -> "<angry> ...")
    seen_emotions: set[str] = set()
    def _dedupe_open_emotion(match: re.Match[str]) -> str:
        full = match.group(0)
        tag = match.group(1).lower()
        if full.startswith("</") or tag not in ALLOWED_EMOTION_TAGS:
            return full
        if tag in seen_emotions:
            return ""
        seen_emotions.add(tag)
        return f"<{tag}>"
    out = ANGLE_TAG_RE.sub(_dedupe_open_emotion, out)
    out = re.sub(r"\s+", " ", out).strip()
    return out


def split_into_safe_chunks(text: str, emotion: str = "", max_chars: int = 460) -> list[str]:
    """Split text > max_chars between sentences, repeating leading emotion tag per part."""
    raw = clean_text_for_tts(text)
    if len(raw) <= max_chars:
        return [raw]

    prefix = f"<{emotion.lower()}>" if emotion and emotion.lower() in ALLOWED_EMOTION_TAGS else ""
    if not prefix:
        m = re.match(r"^\s*<([a-z]+)>", raw)
        if m and m.group(1) in ALLOWED_EMOTION_TAGS:
            prefix = f"<{m.group(1)}>"
            raw = raw[m.end():].strip()

    sentences = SENTENCE_SPLIT_RE.split(raw)
    chunks: list[str] = []
    cur = prefix

    for sent in sentences:
        sent = sent.strip()
        if not sent:
            continue
        candidate = f"{cur} {sent}".strip() if cur and cur != prefix else f"{prefix}{sent}"
        if len(candidate) <= max_chars:
            cur = candidate
        else:
            if cur and cur != prefix:
                chunks.append(cur)
            # Hard wrap if single sentence still exceeds limit
            if len(f"{prefix}{sent}") > max_chars:
                words = sent.split()
                part = prefix
                for w in words:
                    nxt = f"{part} {w}".strip() if part != prefix else f"{prefix}{w}"
                    if len(nxt) <= max_chars:
                        part = nxt
                    else:
                        chunks.append(part)
                        part = f"{prefix}{w}"
                cur = part
            else:
                cur = f"{prefix}{sent}"

    if cur and cur != prefix:
        chunks.append(cur)
    return chunks or [raw[:max_chars]]


def compose_beat_text(spoken_text: str, emotion: str = "", sounds: list[str] | None = None) -> str:
    """Attach optional leading emotion tag and sound cue safely."""
    body = clean_text_for_tts(spoken_text)
    # Remove an existing matching leading tag if user already included it
    if emotion and emotion.lower() in ALLOWED_EMOTION_TAGS:
        em = emotion.lower()
        if not re.match(r"^\s*<(" + "|".join(ALLOWED_EMOTION_TAGS) + r")>", body, re.I):
            body = f"<{em}>{body}"

    if sounds:
        for s in sounds[:2]:
            su = s.upper().strip("[] ")
            if su in ALLOWED_SOUND_TAGS and f"[{su}]" not in body:
                body = f"{body} [{su}]"

    return body.strip()


def roundtrip_audit(intended_with_tags: str, transcribed: str) -> dict:
    """Compare tag-stripped intended script against STT transcript."""
    intended = strip_tags(intended_with_tags)
    actual = (transcribed or "").strip()

    def tokenize(s: str) -> list[str]:
        return [t.lower() for t in WORD_RE.findall(s)]

    exp_tokens = tokenize(intended)
    act_tokens = tokenize(actual)

    if not exp_tokens:
        return {
            "intended": intended,
            "transcribed": actual,
            "match_pct": 0,
            "missing_words": [],
            "extra_words": act_tokens,
            "leaked_tags": [],
        }

    act_pool = list(act_tokens)
    matched = 0
    missing: list[str] = []
    for tok in exp_tokens:
        if tok in act_pool:
            matched += 1
            act_pool.remove(tok)
        else:
            missing.append(tok)

    leaked = [t for t in act_pool if t in LEAKED_WORDS and t not in exp_tokens]
    match_pct = round((matched / len(exp_tokens)) * 100)

    return {
        "intended": intended,
        "transcribed": actual,
        "match_pct": match_pct,
        "missing_words": missing[:10],
        "extra_words": act_pool[:10],
        "leaked_tags": leaked,
    }
