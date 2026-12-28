import type {
  ABReveal,
  ABStats,
  AppConfig,
  AuditResult,
  Beat,
  SceneData,
  TakeResult,
  TelemetryResponse,
} from "./types";

function getDeviceId(): string {
  const key = "dcl_device_id";
  try {
    let id = localStorage.getItem(key);
    if (!id) {
      id =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
      localStorage.setItem(key, id);
    }
    return id;
  } catch {
    return "";
  }
}

function deviceHeaders(extra?: HeadersInit): Headers {
  const h = new Headers(extra);
  const id = getDeviceId();
  if (id) h.set("X-Device-Id", id);
  return h;
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    credentials: "same-origin",
    headers: deviceHeaders(init?.headers),
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      msg = data.detail || msg;
    } catch {
      msg = await res.text().catch(() => msg);
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getConfig: () => apiJson<AppConfig>("/api/config"),

  direct: (payload: {
    prompt: string;
    doc_context: string;
    format: string;
    duration: string;
    language_code: string;
    cast_count: number;
    arc: string;
    preferred_voices?: string[];
  }) =>
    apiJson<SceneData>("/api/direct", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  validateBeat: (text: string) =>
    apiJson<{ chars: number; issues: Beat["issues"] }>("/api/validate-beat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    }),

  translateBeats: (beats: Beat[], target_language: string, register: string) =>
    apiJson<{ beats: Beat[]; language_code: string; register: string }>("/api/translate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ beats, target_language, register }),
    }),

  transliterate: (text: string, target_language: string) =>
    apiJson<{ text: string; ok: boolean }>("/api/transliterate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, target_language }),
    }),

  parseDoc: async (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return apiJson<{ ok: boolean; text: string; source: string }>("/api/parse-doc", {
      method: "POST",
      body: fd,
    });
  },

  transcribeVoice: async (blob: Blob, language_code = "unknown") => {
    const fd = new FormData();
    fd.append("file", blob, "voice.webm");
    fd.append("language_code", language_code);
    return apiJson<{ ok: boolean; transcript: string; language_code?: string }>(
      "/api/transcribe-voice",
      { method: "POST", body: fd }
    );
  },

  renderBeat: (beat: Beat, take_count = 1, use_latest = true) =>
    apiJson<{ beat_id: string; takes: TakeResult[] }>("/api/render-beat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ beat, take_count, use_latest }),
    }),

  streamBeats: async (
    beats: Beat[],
    use_latest: boolean,
    onEvent: (evt: { event: string; beat_id?: string; result?: TakeResult }) => void
  ) => {
    const res = await fetch("/api/render-beats-stream", {
      method: "POST",
      credentials: "same-origin",
      headers: deviceHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ beats, use_latest }),
    });
    if (!res.ok || !res.body) {
      throw new Error(`Stream failed (HTTP ${res.status})`);
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split("\n\n");
      buffer = parts.pop() || "";
      for (const part of parts) {
        const line = part.trim();
        if (!line.startsWith("data:")) continue;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr) continue;
        try {
          onEvent(JSON.parse(jsonStr));
        } catch {
          // skip malformed chunk
        }
      }
    }
  },

  stitch: (clips: { filename: string; pause_ms: number }[]) =>
    apiJson<{
      ok: boolean;
      filename: string;
      audio_url: string;
      duration_sec: number;
      disclosure: string;
    }>("/api/stitch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clips }),
    }),

  blindAB: (payload: {
    text: string;
    language_code: string;
    speaker: string;
    pace?: number;
    pitch?: number;
    loudness?: number;
  }) =>
    apiJson<{
      match_id: string;
      text: string;
      voice_a: { label: string; audio_url: string; duration_sec?: number };
      voice_b: { label: string; audio_url: string; duration_sec?: number };
    }>("/api/lab/blind-ab", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  blindVote: (match_id: string, choice: "A" | "B" | "tie") =>
    apiJson<ABReveal>("/api/lab/blind-vote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ match_id, choice }),
    }),

  abStats: () => apiJson<ABStats>("/api/lab/ab-stats"),

  fadeCheck: (beats: Beat[]) =>
    apiJson<{
      combined_chars: number;
      one_shot: TakeResult;
      split_stitched: { audio_url: string; duration_sec: number; filename: string } | null;
      split_count: number;
    }>("/api/lab/fade-check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ beats }),
    }),

  personaClash: (text: string, language_code: string, speakers: string[] = []) =>
    apiJson<{
      items: Array<TakeResult & { speaker: string; name: string; category: string }>;
    }>("/api/lab/persona-clash", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, language_code, speakers }),
    }),

  roundtripAudit: (filename: string, intended_text: string, language_code: string) =>
    apiJson<AuditResult>("/api/lab/roundtrip-audit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename, intended_text, language_code }),
    }),

  telemetry: () => apiJson<TelemetryResponse>("/api/telemetry"),

  feedbackMarkdown: async () => {
    const res = await fetch("/api/feedback-export");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
  },
};
