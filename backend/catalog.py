"""Public-safe catalog for Director's Cut Lab.

Never store private model IDs, API keys, or early-access URLs here.
"""

from __future__ import annotations

LATEST_TTS_LABEL = "Sarvam's latest TTS model"
FLASH_TTS_LABEL = "Bulbul v4 Flash"

EMOTION_TAGS = [
    {"tag": "happy", "label": "Happy", "hint": "Joy, good news"},
    {"tag": "sad", "label": "Sad", "hint": "Grief, a goodbye"},
    {"tag": "angry", "label": "Angry", "hint": "Anger, confrontation"},
    {"tag": "fear", "label": "Fear", "hint": "Panic, suspense"},
    {"tag": "confused", "label": "Confused", "hint": "Doubt, puzzlement"},
    {"tag": "whisper", "label": "Whisper", "hint": "Secrets, night scenes"},
    {"tag": "shout", "label": "Shout", "hint": "Warnings, calling out"},
    {"tag": "lust", "label": "Romantic", "hint": "Adult romance"},
]

SOUND_TAGS = [
    {"tag": "LAUGH", "label": "[LAUGH]", "hint": "Amusement, relief"},
    {"tag": "SIGH", "label": "[SIGH]", "hint": "Tiredness, giving in"},
    {"tag": "CRY", "label": "[CRY]", "hint": "Grief, overwhelmed"},
    {"tag": "COUGH", "label": "[COUGH]", "hint": "Illness, awkward pause"},
]

LANGUAGES = [
    {"code": "te-IN", "name": "Telugu", "native": "తెలుగు"},
    {"code": "hi-IN", "name": "Hindi", "native": "हिन्दी"},
    {"code": "en-IN", "name": "English (IN)", "native": "English"},
    {"code": "ta-IN", "name": "Tamil", "native": "தமிழ்"},
    {"code": "kn-IN", "name": "Kannada", "native": "ಕನ್ನಡ"},
    {"code": "ml-IN", "name": "Malayalam", "native": "മലയാളം"},
    {"code": "mr-IN", "name": "Marathi", "native": "मराठी"},
    {"code": "bn-IN", "name": "Bengali", "native": "বাংলা"},
    {"code": "gu-IN", "name": "Gujarati", "native": "ગુજરાતી"},
    {"code": "pa-IN", "name": "Punjabi", "native": "ਪੰਜਾਬੀ"},
    {"code": "od-IN", "name": "Odia", "native": "ଓଡ଼ିଆ"},
]

FORMATS = [
    {
        "id": "ad",
        "label": "Ad / Promo / Reel",
        "short": "Ad / Promo",
        "desc": "Hook-driven radio ads, product spots, and reel voice-overs",
        "default_voices": ["varun_en_ads", "ishita_hi_ads_informal", "shubh_hi_ads"],
    },
    {
        "id": "short_film",
        "label": "Short Film / Dialogue",
        "short": "Short Film",
        "desc": "Multi-character scenes with emotions, pauses, and reactions",
        "default_voices": ["tarun_te_narration", "kavitha_te_narration", "rustom_en_suspense"],
    },
    {
        "id": "story",
        "label": "Story / Mythology",
        "short": "Story",
        "desc": "Expressive narration, audiobooks, kids, and devotional drama",
        "default_voices": ["kavitha_te_narration", "girish_hi_devotional", "chhavi_hi_kids"],
    },
    {
        "id": "explainer",
        "label": "Podcast / News / Explainer",
        "short": "Explainer",
        "desc": "Clear breakdowns, casual talks, sports, and breaking news",
        "default_voices": ["dev_en_conversational", "simran_hi_news_breaking", "payal_en_edtech"],
    },
    {
        "id": "document_drama",
        "label": "Document Drama",
        "short": "Doc Drama",
        "desc": "Turn dry bills, notices, or contracts into performed audio",
        "default_voices": ["roopa_hi_recovery", "mukul_hi_suspense", "anand_hi_documentary"],
    },
]

DURATIONS = [
    {"id": "15s", "label": "15s reel", "beats": 3, "words": 35},
    {"id": "30s", "label": "30s ad", "beats": 4, "words": 70},
    {"id": "60s", "label": "60s scene", "beats": 6, "words": 135},
    {"id": "120s", "label": "2 min story", "beats": 9, "words": 260},
    {"id": "full", "label": "Full script", "beats": 36, "words": 600},
]

EMOTION_ARCS = [
    {"id": "auto", "label": "Director's choice"},
    {"id": "upbeat", "label": "Upbeat & warm"},
    {"id": "tense", "label": "Tense & whispery"},
    {"id": "twist", "label": "Angry -> sad twist"},
    {"id": "playful", "label": "Playful & dramatic"},
    {"id": "calm", "label": "Calm & cinematic"},
]

REGISTERS = [
    {"id": "modern-colloquial", "label": "Colloquial"},
    {"id": "formal", "label": "Formal"},
    {"id": "classic-colloquial", "label": "Classic"},
    {"id": "code-mixed", "label": "Code-mixed"},
]

VOICE_ARCHETYPES = [
    # Ads & Promos / Reels / Sports
    {"id": "varun_en_ads", "name": "Varun", "gender": "male", "category": "Ads & Promos", "lang": "en-IN", "style": "Punchy ad host"},
    {"id": "ishita_hi_ads_informal", "name": "Ishita", "gender": "female", "category": "Ads & Promos", "lang": "hi-IN", "style": "Warm informal ad"},
    {"id": "shubh_hi_ads", "name": "Shubh", "gender": "male", "category": "Ads & Promos", "lang": "hi-IN", "style": "Bold promo voice"},
    {"id": "ritu_hi_social_lively", "name": "Ritu", "gender": "female", "category": "Reels & Social", "lang": "hi-IN", "style": "Lively creator"},
    {"id": "ojas_en_social", "name": "Ojas", "gender": "male", "category": "Reels & Social", "lang": "en-IN", "style": "Energetic reel"},
    {"id": "ashwin_en_sports_energetic", "name": "Ashwin", "gender": "male", "category": "Sports", "lang": "en-IN", "style": "High-energy commentary"},
    {"id": "ratan_hi_sports", "name": "Ratan", "gender": "male", "category": "Sports", "lang": "hi-IN", "style": "Stadium energy"},
    # Horror / Suspense / Romantic / Whisper
    {"id": "mukul_hi_suspense", "name": "Mukul", "gender": "male", "category": "Horror & Suspense", "lang": "hi-IN", "style": "Dark suspense"},
    {"id": "rustom_en_suspense", "name": "Rustom", "gender": "male", "category": "Horror & Suspense", "lang": "en-IN", "style": "Thriller narrator"},
    {"id": "aravind_ta_suspense", "name": "Aravind", "gender": "male", "category": "Horror & Suspense", "lang": "ta-IN", "style": "Tamil suspense"},
    {"id": "bimal_bn_suspense", "name": "Bimal", "gender": "male", "category": "Horror & Suspense", "lang": "bn-IN", "style": "Bengali suspense"},
    {"id": "simran_hi_latenight", "name": "Simran", "gender": "female", "category": "Soft & Whisper", "lang": "hi-IN", "style": "Soft late-night"},
    {"id": "neha_en_latenight", "name": "Neha", "gender": "female", "category": "Soft & Whisper", "lang": "en-IN", "style": "Gentle whisper-ready"},
    {"id": "ratan_hi_latenight_warm", "name": "Ratan Warm", "gender": "male", "category": "Soft & Whisper", "lang": "hi-IN", "style": "Warm intimate"},
    {"id": "sanchita_hi_romantic", "name": "Sanchita", "gender": "female", "category": "Romantic", "lang": "hi-IN", "style": "Romantic story"},
    {"id": "chandrika_en_stories", "name": "Chandrika", "gender": "female", "category": "Romantic", "lang": "en-IN", "style": "Expressive stories"},
    # Regional Narration (supported directly on Sarvam's latest TTS model)
    {"id": "kavitha_te_narration", "name": "Kavitha", "gender": "female", "category": "Regional Narration", "lang": "te-IN", "style": "Telugu narration"},
    {"id": "tarun_te_narration", "name": "Tarun", "gender": "male", "category": "Regional Narration", "lang": "te-IN", "style": "Telugu deep narration"},
    {"id": "gokul_ta_narration", "name": "Gokul", "gender": "male", "category": "Regional Narration", "lang": "ta-IN", "style": "Tamil narration"},
    {"id": "suchitra_kn_narration", "name": "Suchitra", "gender": "female", "category": "Regional Narration", "lang": "kn-IN", "style": "Kannada narration"},
    {"id": "mrunal_mr_narration", "name": "Mrunal", "gender": "female", "category": "Regional Narration", "lang": "mr-IN", "style": "Marathi narration"},
    {"id": "mukul_mr_stories", "name": "Mukul MR", "gender": "male", "category": "Regional Narration", "lang": "mr-IN", "style": "Marathi stories"},
    {"id": "harpreet_pa_narration", "name": "Harpreet", "gender": "male", "category": "Regional Narration", "lang": "pa-IN", "style": "Punjabi narration"},
    # Kids / Mythology / Documentary / News / Podcast / Utility
    {"id": "chhavi_hi_kids", "name": "Chhavi", "gender": "female", "category": "Kids & Stories", "lang": "hi-IN", "style": "Playful kids"},
    {"id": "nupur_en_kids", "name": "Nupur", "gender": "female", "category": "Kids & Stories", "lang": "en-IN", "style": "Bright cartoon"},
    {"id": "girish_hi_devotional", "name": "Girish", "gender": "male", "category": "Mythology", "lang": "hi-IN", "style": "Epic devotional"},
    {"id": "anand_hi_documentary", "name": "Anand", "gender": "male", "category": "Documentary", "lang": "hi-IN", "style": "Rich documentary"},
    {"id": "girish_en_documentary", "name": "Girish EN", "gender": "male", "category": "Documentary", "lang": "en-IN", "style": "Calm documentary"},
    {"id": "simran_hi_news_breaking", "name": "Simran News", "gender": "female", "category": "News & Anchors", "lang": "hi-IN", "style": "Breaking news anchor"},
    {"id": "dev_en_conversational", "name": "Dev", "gender": "male", "category": "Podcast & Talk", "lang": "en-IN", "style": "Natural podcast host"},
    {"id": "ritu_hi_conversation", "name": "Ritu Talk", "gender": "female", "category": "Podcast & Talk", "lang": "hi-IN", "style": "Casual host"},
    {"id": "payal_en_edtech", "name": "Payal", "gender": "female", "category": "E-Learning", "lang": "en-IN", "style": "Clear teacher"},
    {"id": "roopa_hi_recovery", "name": "Roopa", "gender": "female", "category": "Payment Recovery", "lang": "hi-IN", "style": "Firm reminder"},
    {"id": "rohan_en_recovery", "name": "Rohan", "gender": "male", "category": "Payment Recovery", "lang": "en-IN", "style": "Urgent reminder"},
    {"id": "aparna_en_companion", "name": "Aparna", "gender": "female", "category": "Companion", "lang": "en-IN", "style": "Friendly companion"},
    {"id": "roopa_hi_companion", "name": "Roopa Warm", "gender": "female", "category": "Companion", "lang": "hi-IN", "style": "Friendly Hindi"},
]

PRESETS = [
    {
        "id": "ad_chai",
        "title": "30s Radio Ad",
        "subtitle": "Turn a one-line pitch into an upbeat ad with emotional punch",
        "icon": "megaphone",
        "format": "ad",
        "duration": "30s",
        "language": "hi-IN",
        "cast_count": 2,
        "arc": "upbeat",
        "prompt": "A playful 30-second radio ad for 'Raat Ki Chai', a midnight Irani chai stall near Charminar serving hot ginger chai and Osmania biscuits until 3 AM. Two friends talking, one exhausted, one thrilled.",
    },
    {
        "id": "film_rain",
        "title": "Short Film Dialogue",
        "subtitle": "Multi-character scene with whispers, sighs, and tension",
        "icon": "clapperboard",
        "format": "short_film",
        "duration": "30s",
        "language": "te-IN",
        "cast_count": 2,
        "arc": "twist",
        "prompt": "Two old friends meet inside a quiet café during heavy rain in Hyderabad. One returns a locked brass key they promised to guard forever. Start calm and suspicious, twist into shock and regret.",
    },
    {
        "id": "doc_bill",
        "title": "Document Drama",
        "subtitle": "Drop a bill or notice and hear the fine print performed",
        "icon": "file-text",
        "format": "document_drama",
        "duration": "30s",
        "language": "en-IN",
        "cast_count": 2,
        "arc": "tense",
        "prompt": "Electricity Bill Notice — Consumer ID 44910. Total due: Rs 4,850. Due date: 28 December. Late penalty: Rs 350 plus automatic disconnection warning after 5 days. Turn this dry notice into a dramatic thriller warning.",
    },
]

# Observed spend from local Indus usage dashboard (indicative only).
OBSERVED_RATES = {
    "latest_tts_per_1k_chars": 1.02,
    "flash_tts_per_1k_chars": 2.00,
    "stt_per_min": 0.45,
}
