import { useRef, useState } from "react";
import {
  ArrowUp,
  Clapperboard,
  FileText,
  Loader2,
  Megaphone,
  Mic,
  MicOff,
  Paperclip,
  Users,
  X,
} from "lucide-react";
import type { AppConfig, PresetItem } from "../types";
import { api } from "../api";

interface HomeComposerProps {
  config: AppConfig;
  prompt: string;
  setPrompt: (v: string) => void;
  format: string;
  setFormat: (v: string) => void;
  duration: string;
  setDuration: (v: string) => void;
  language: string;
  setLanguage: (v: string) => void;
  castCount: number;
  setCastCount: (v: number) => void;
  preferredVoices: string[];
  setPreferredVoices: (v: string[]) => void;
  arc: string;
  setArc: (v: string) => void;
  docContext: string;
  docName: string;
  onDocLoaded: (name: string, text: string) => void;
  onClearDoc: () => void;
  loading: boolean;
  error: string | null;
  onGenerate: () => void;
  onSelectPreset: (preset: PresetItem) => void;
}

function PresetIcon({ name }: { name: string }) {
  const cls = "h-[18px] w-[18px] text-[#141413]";
  if (name === "megaphone") return <Megaphone className={cls} strokeWidth={1.5} />;
  if (name === "clapperboard") return <Clapperboard className={cls} strokeWidth={1.5} />;
  return <FileText className={cls} strokeWidth={1.5} />;
}

export function HomeComposer({
  config,
  prompt,
  setPrompt,
  format,
  setFormat,
  duration,
  setDuration,
  language,
  setLanguage,
  castCount,
  setCastCount,
  preferredVoices,
  setPreferredVoices,
  arc,
  setArc,
  docContext,
  docName,
  onDocLoaded,
  onClearDoc,
  loading,
  error,
  onGenerate,
  onSelectPreset,
}: HomeComposerProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [showCastPicker, setShowCastPicker] = useState(false);

  const selectedCount = preferredVoices.filter(Boolean).length;
  const setVoiceSlot = (idx: number, voiceId: string) => {
    const next = [...preferredVoices];
    while (next.length < castCount) next.push("");
    next[idx] = voiceId;
    setPreferredVoices(next.slice(0, castCount));
  };

  const canSubmit = !loading && (prompt.trim().length > 0 || docContext.trim().length > 0);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLocalError(null);
    setUploadingDoc(true);
    try {
      const res = await api.parseDoc(file);
      onDocLoaded(file.name, res.text);
      if (format !== "document_drama") setFormat("document_drama");
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Could not parse document.");
    } finally {
      setUploadingDoc(false);
      e.target.value = "";
    }
  };

  const toggleMic = async () => {
    setLocalError(null);
    if (recording) {
      mediaRef.current?.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        setTranscribing(true);
        try {
          const res = await api.transcribeVoice(blob, "unknown");
          if (res.transcript) {
            setPrompt(prompt ? `${prompt} ${res.transcript}` : res.transcript);
          }
        } catch (err) {
          setLocalError(err instanceof Error ? err.message : "Voice transcription failed.");
        } finally {
          setTranscribing(false);
        }
      };
      mediaRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      setLocalError("Microphone permission unavailable.");
    }
  };

  return (
    <div className="mx-auto flex min-h-full w-full max-w-[740px] flex-col items-center justify-center px-6 py-12">
      <h1 className="mb-7 font-serif text-[40px] font-normal leading-tight tracking-[-0.025em] text-[#141413]">
        Direct a scene.
      </h1>

      {/* Signature Dual-Layer Composer Shell (matched to Sarvam Cowork reference) */}
      <div className="w-full rounded-[24px] bg-[#f4f4f3] p-1.5">
        {/* Compact Director Controls Strip */}
        <div className="flex flex-wrap items-center gap-1.5 px-2.5 pb-2 pt-1.5 text-[12px] text-[#5c5c59]">
          <label className="flex items-center gap-1.5 rounded-lg px-2 py-1 transition hover:bg-[#e9e9e7]">
            <span className="text-[#8a8a86]">Format</span>
            <select
              value={format}
              onChange={(e) => setFormat(e.target.value)}
              className="cursor-pointer bg-transparent font-medium text-[#141413] outline-none"
            >
              {config.formats.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.short}
                </option>
              ))}
            </select>
          </label>

          <span className="text-[#d6d6d2]">·</span>

          <label className="flex items-center gap-1.5 rounded-lg px-2 py-1 transition hover:bg-[#e9e9e7]">
            <span className="text-[#8a8a86]">Length</span>
            <select
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              className="cursor-pointer bg-transparent font-medium text-[#141413] outline-none"
            >
              {config.durations.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>

          <span className="text-[#d6d6d2]">·</span>

          <label className="flex items-center gap-1.5 rounded-lg px-2 py-1 transition hover:bg-[#e9e9e7]">
            <span className="text-[#8a8a86]">Cast</span>
            <select
              value={castCount}
              onChange={(e) => setCastCount(Number(e.target.value))}
              className="cursor-pointer bg-transparent font-medium text-[#141413] outline-none"
            >
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? "voice" : "voices"}
                </option>
              ))}
            </select>
          </label>

          <span className="text-[#d6d6d2]">·</span>

          <label className="flex items-center gap-1.5 rounded-lg px-2 py-1 transition hover:bg-[#e9e9e7]">
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="cursor-pointer bg-transparent font-medium text-[#141413] outline-none"
            >
              {config.languages.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>

          <span className="text-[#d6d6d2]">·</span>

          <label className="flex items-center gap-1.5 rounded-lg px-2 py-1 transition hover:bg-[#e9e9e7]">
            <select
              value={arc}
              onChange={(e) => setArc(e.target.value)}
              className="cursor-pointer bg-transparent font-medium text-[#141413] outline-none"
            >
              {config.emotion_arcs.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={() => setShowCastPicker((v) => !v)}
            className={`ml-auto inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium transition ${
              showCastPicker || selectedCount > 0
                ? "bg-[#eef2e9] text-[#425833]"
                : "text-[#6b6b68] hover:bg-[#e9e9e7] hover:text-[#141413]"
            }`}
          >
            <Users className="h-3.5 w-3.5" strokeWidth={1.6} />
            {selectedCount > 0 ? `${selectedCount} pinned` : "Voices"}
          </button>
        </div>

        {/* Optional Clean Voice Picker Strip (collapsed by default) */}
        {showCastPicker && (
          <div className="mb-1.5 flex flex-wrap items-center gap-2 rounded-2xl border border-[#e6e6e4] bg-[#fafaf9] px-3 py-2">
            {Array.from({ length: castCount }).map((_, idx) => (
              <label
                key={idx}
                className="flex min-w-[155px] flex-1 items-center gap-1.5 rounded-xl border border-[#e6e6e4] bg-white px-2.5 py-1.5 text-[11.5px]"
              >
                <span className="shrink-0 font-mono text-[10px] text-[#8a8a86]">
                  Voice {idx + 1}
                </span>
                <select
                  value={preferredVoices[idx] || ""}
                  onChange={(e) => setVoiceSlot(idx, e.target.value)}
                  className="min-w-0 flex-1 cursor-pointer truncate bg-transparent font-medium text-[#141413] outline-none"
                >
                  <option value="">Auto-cast</option>
                  {config.voices.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} · {v.lang.slice(0, 2).toUpperCase()} · {v.category}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        )}

        {/* Inner Crisp White Input Card */}
        <div className="rounded-[18px] border border-[#e6e6e4] bg-white px-4 pb-3 pt-3.5 shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
          {docName && (
            <div className="mb-2.5 flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#e4e8de] bg-[#eef2e9] px-2.5 py-1 text-[11px] font-medium text-[#4b603c]">
                <FileText className="h-3 w-3" strokeWidth={1.75} />
                {docName} ({docContext.length} chars)
                <button
                  type="button"
                  onClick={onClearDoc}
                  className="ml-0.5 rounded-full p-0.5 hover:bg-[#dfe6d7]"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            </div>
          )}

          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && canSubmit) {
                e.preventDefault();
                onGenerate();
              }
            }}
            placeholder="Describe a vague ad idea, paste a rough dialogue, or attach a document..."
            className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-[#141413] placeholder:text-[#a0a09b] outline-none"
          />

          <div className="mt-2 flex items-center justify-between">
            <div className="flex items-center gap-1">
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md"
                onChange={handleFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={uploadingDoc}
                title="Attach document, PDF, or image (Sarvam Vision)"
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#5c5c59] transition hover:bg-[#f4f4f3] hover:text-[#141413]"
              >
                {uploadingDoc ? (
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.6} />
                ) : (
                  <Paperclip className="h-[17px] w-[17px]" strokeWidth={1.6} />
                )}
              </button>
              {(uploadingDoc || transcribing) && (
                <span className="ml-1 text-[11px] text-[#6b6b68]">
                  {uploadingDoc ? "Parsing document..." : "Transcribing voice..."}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleMic}
                title={recording ? "Stop recording" : "Dictate idea (Saaras STT)"}
                className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
                  recording
                    ? "bg-[#f9e7e4] text-[#b43c2c]"
                    : "text-[#5c5c59] hover:bg-[#f4f4f3] hover:text-[#141413]"
                }`}
              >
                {recording ? (
                  <MicOff className="h-[17px] w-[17px]" strokeWidth={1.6} />
                ) : (
                  <Mic className="h-[17px] w-[17px]" strokeWidth={1.6} />
                )}
              </button>

              <button
                type="button"
                onClick={onGenerate}
                disabled={!canSubmit}
                aria-label="Direct script and generate audio"
                className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
                  canSubmit
                    ? "bg-[#141413] text-white hover:bg-[#2d2d2a]"
                    : "bg-[#8a8a86] text-white/90 opacity-65"
                }`}
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
                ) : (
                  <ArrowUp className="h-4 w-4" strokeWidth={2} />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Subtle muted disclosure matching reference line */}
      <p className="mt-3 text-center text-[11.5px] text-[#a3a3a0]">
        Generated voices are AI-performed with {config.latest_tts_label}. Please disclose before publishing.
      </p>

      {(error || localError) && (
        <div className="mt-4 w-full rounded-xl border border-[#eed4d0] bg-[#fdf5f3] px-4 py-2.5 text-[12.5px] text-[#9e3326]">
          {error || localError}
        </div>
      )}

      {/* 3 Minimalist Preset Starter Cards */}
      <div className="mt-10 grid w-full grid-cols-1 gap-3.5 sm:grid-cols-3">
        {config.presets.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => onSelectPreset(preset)}
            className="group flex flex-col items-start rounded-[18px] border border-[#eaeae8] bg-white p-5 text-left transition duration-150 hover:border-[#d4d4d0] hover:bg-[#fcfcfb]"
          >
            <div className="mb-4 flex h-8 w-8 items-center justify-center rounded-lg text-[#141413] transition group-hover:scale-[1.04]">
              <PresetIcon name={preset.icon} />
            </div>
            <div className="text-[13.5px] font-medium text-[#141413]">{preset.title}</div>
            <div className="mt-1 text-[12px] leading-[1.45] text-[#6b6b68]">
              {preset.subtitle}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
