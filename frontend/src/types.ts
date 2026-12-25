export interface ConfigItem {
  id?: string;
  code?: string;
  tag?: string;
  label?: string;
  short?: string;
  name?: string;
  native?: string;
  desc?: string;
  hint?: string;
  beats?: number;
  words?: number;
}

export interface VoiceArchetype {
  id: string;
  name: string;
  gender?: string;
  category: string;
  lang: string;
  style: string;
}

export interface PresetItem {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  format: string;
  duration: string;
  language: string;
  cast_count: number;
  arc: string;
  prompt: string;
}

export interface AppConfig {
  app_name: string;
  subtitle: string;
  latest_tts_label: string;
  flash_tts_label: string;
  status: {
    api_key_configured: boolean;
    latest_tts_configured: boolean;
  };
  formats: { id: string; label: string; short: string; desc: string }[];
  durations: { id: string; label: string; beats: number; words: number }[];
  emotion_arcs: { id: string; label: string }[];
  emotion_tags: { tag: string; label: string; hint: string }[];
  sound_tags: { tag: string; label: string; hint: string }[];
  languages: { code: string; name: string; native: string }[];
  registers: { id: string; label: string }[];
  voices: VoiceArchetype[];
  presets: PresetItem[];
}

export interface ValidationIssue {
  level: "error" | "warn" | "info";
  message: string;
}

export interface Beat {
  id: string;
  speaker_name: string;
  voice_id: string;
  language_code: string;
  emotion: string;
  sounds: string[];
  text: string;
  pace: number;
  pitch: number;
  loudness: number;
  pause_ms: number;
  gloss?: string;
  issues: ValidationIssue[];
}

export interface TakeResult {
  take: number;
  ok: boolean;
  filename?: string;
  audio_url?: string;
  duration_sec?: number | null;
  elapsed_sec?: number;
  estimated_inr?: number;
  chars?: number;
  request_id?: string | null;
  warnings?: string[];
  status?: number | null;
  error?: string;
  model_label?: string;
}

export interface BeatAudioState {
  status: "idle" | "queued" | "rendering" | "done" | "error";
  takes: TakeResult[];
  selectedTake: number;
  error?: string;
}

export interface SceneData {
  title: string;
  logline: string;
  language_code: string;
  detected_source_language?: string | null;
  format: string;
  duration: string;
  beats: Beat[];
}

export interface TelemetryEntry {
  id: string;
  timestamp: string;
  product: string;
  endpoint: string;
  status: number | null;
  ok: boolean;
  elapsed_sec?: number;
  chars?: number;
  estimated_inr?: number;
  request_id?: string | null;
  warnings?: string[];
  error?: string;
  language_code?: string;
  speaker?: string;
}

export interface TelemetryResponse {
  summary: {
    total_requests: number;
    ok_requests: number;
    error_requests: number;
    warnings_count: number;
    avg_latency_sec: number;
    estimated_inr: number;
    errors_by_status: Record<string, number>;
  };
  entries: TelemetryEntry[];
}

export interface ABReveal {
  vote: {
    match_id: string;
    choice: string;
    winner_key: string;
    winner_label: string;
  };
  reveal: {
    A: {
      model_label: string;
      elapsed_sec: number;
      estimated_inr: number;
      warnings: string[];
      request_id?: string | null;
    };
    B: {
      model_label: string;
      elapsed_sec: number;
      estimated_inr: number;
      warnings: string[];
      request_id?: string | null;
    };
  };
  stats: ABStats;
}

export interface ABStats {
  total_votes: number;
  latest_wins: number;
  flash_wins: number;
  ties: number;
  recent: Array<{
    match_id: string;
    winner_label: string;
    language_code: string;
    speaker: string;
  }>;
}

export interface AuditResult {
  ok: boolean;
  intended?: string;
  transcribed?: string;
  match_pct?: number;
  missing_words?: string[];
  extra_words?: string[];
  leaked_tags?: string[];
  elapsed_sec?: number;
  detected_language?: string | null;
  error?: string;
}
