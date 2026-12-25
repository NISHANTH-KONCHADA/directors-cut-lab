import { useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Download,
  FlaskConical,
  Languages,
  Loader2,
  Plus,
  RefreshCw,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";
import type {
  AppConfig,
  Beat,
  BeatAudioState,
  SceneData,
} from "../types";
import { AudioPlayer } from "./AudioPlayer";

interface StudioViewProps {
  config: AppConfig;
  scene: SceneData;
  setScene: (s: SceneData) => void;
  audioMap: Record<string, BeatAudioState>;
  isRenderingAll: boolean;
  masterUrl: string | null;
  masterDuration: number | null;
  masterLoading: boolean;
  translating: boolean;
  error: string | null;
  onBackHome: () => void;
  onRenderAll: () => void;
  onRenderBeat: (beat: Beat, takeCount: number) => void;
  onSelectTake: (beatId: string, takeNum: number) => void;
  onStitchMaster: () => void;
  onTranslate: (targetLang: string, register: string) => void;
  onUpdateBeat: (beatId: string, patch: Partial<Beat>) => void;
  onChangeCharacterVoice: (speakerName: string, voiceId: string) => void;
  onAddBeat: () => void;
  onDeleteBeat: (beatId: string) => void;
  onSendToLab: (beat: Beat, tab?: "ab" | "stress" | "audit") => void;
}

export function StudioView({
  config,
  scene,
  setScene,
  audioMap,
  isRenderingAll,
  masterUrl,
  masterDuration,
  masterLoading,
  translating,
  error,
  onBackHome,
  onRenderAll,
  onRenderBeat,
  onSelectTake,
  onStitchMaster,
  onTranslate,
  onUpdateBeat,
  onChangeCharacterVoice,
  onAddBeat,
  onDeleteBeat,
  onSendToLab,
}: StudioViewProps) {
  const [translateLang, setTranslateLang] = useState(scene.language_code);
  const [translateReg, setTranslateReg] = useState("modern-colloquial");
  const [openSliders, setOpenSliders] = useState<Record<string, boolean>>({});

  const completedCount = scene.beats.filter((b) => audioMap[b.id]?.status === "done").length;

  // Group unique characters so users can swap a character's voice across all their beats in 1 click.
  const castRoster = Array.from(
    scene.beats.reduce((map, b) => {
      const key = b.speaker_name;
      const prev = map.get(key);
      if (prev) {
        prev.count += 1;
      } else {
        map.set(key, { name: key, voiceId: b.voice_id, count: 1 });
      }
      return map;
    }, new Map<string, { name: string; voiceId: string; count: number }>()).values()
  );

  const toggleSound = (beat: Beat, soundTag: string) => {
    const marker = `[${soundTag}]`;
    if (beat.text.includes(marker)) {
      const cleaned = beat.text.replace(marker, "").replace(/\s+/g, " ").trim();
      onUpdateBeat(beat.id, {
        text: cleaned,
        sounds: beat.sounds.filter((s) => s !== soundTag),
      });
    } else if (beat.sounds.length < 2) {
      onUpdateBeat(beat.id, {
        text: `${beat.text.trim()} ${marker}`,
        sounds: [...beat.sounds, soundTag],
      });
    }
  };

  const applyEmotion = (beat: Beat, emotion: string) => {
    const stripped = beat.text.replace(/^\s*<[^>]+>\s*/, "");
    onUpdateBeat(beat.id, {
      emotion,
      text: `<${emotion}>${stripped}`,
    });
  };

  return (
    <div className="flex h-full flex-col">
      {/* Clean Minimal Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ececea] bg-white px-6 py-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onBackHome}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#6b6b68] transition hover:bg-[#f4f4f3] hover:text-[#141413]"
            title="Back to composer"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.6} />
          </button>
          <div className="min-w-0">
            <input
              value={scene.title}
              onChange={(e) => setScene({ ...scene, title: e.target.value })}
              className="w-full min-w-[180px] truncate bg-transparent font-serif text-[22px] leading-tight text-[#141413] outline-none"
            />
            <div className="flex items-center gap-2 text-[11.5px] text-[#6b6b68]">
              <span>{config.formats.find((f) => f.id === scene.format)?.short || scene.format}</span>
              <span>·</span>
              <span>{scene.beats.length} beats</span>
              <span>·</span>
              <span className="font-mono">{scene.language_code}</span>
              {scene.detected_source_language && (
                <>
                  <span>·</span>
                  <span>source detected: {scene.detected_source_language}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Mayura Translate Switcher */}
          <div className="flex items-center gap-1.5 rounded-full border border-[#e6e6e4] bg-[#fafaf9] px-2.5 py-1 text-[12px]">
            <Languages className="h-3.5 w-3.5 text-[#6b6b68]" strokeWidth={1.6} />
            <select
              value={translateLang}
              onChange={(e) => setTranslateLang(e.target.value)}
              className="cursor-pointer bg-transparent font-medium text-[#141413] outline-none"
            >
              {config.languages.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name}
                </option>
              ))}
            </select>
            <select
              value={translateReg}
              onChange={(e) => setTranslateReg(e.target.value)}
              className="cursor-pointer bg-transparent text-[#6b6b68] outline-none"
            >
              {config.registers.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => onTranslate(translateLang, translateReg)}
              disabled={translating}
              className="ml-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-[#141413] shadow-xs ring-1 ring-[#e2e2df] transition hover:bg-[#f4f4f3]"
            >
              {translating ? "..." : "Adapt"}
            </button>
          </div>

          <button
            type="button"
            onClick={onRenderAll}
            disabled={isRenderingAll}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#141413] px-4 py-1.5 text-[12.5px] font-medium text-white transition hover:bg-[#2c2c2a] disabled:opacity-60"
          >
            {isRenderingAll ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" strokeWidth={1.6} />
            )}
            {isRenderingAll ? `Rendering ${completedCount}/${scene.beats.length}` : "Render all"}
          </button>

          <button
            type="button"
            onClick={() => scene.beats[0] && onSendToLab(scene.beats[0], "ab")}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#dce4d3] bg-[#eef2e9] px-3.5 py-1.5 text-[12.5px] font-medium text-[#425833] transition hover:bg-[#e3ebda]"
          >
            <FlaskConical className="h-3.5 w-3.5" strokeWidth={1.6} />
            Test in Lab
          </button>
        </div>
      </div>

      {error && (
        <div className="mx-6 mt-4 rounded-xl border border-[#eed4d0] bg-[#fdf5f3] px-4 py-2.5 text-[12.5px] text-[#9e3326]">
          {error}
        </div>
      )}

      {/* Parallel Split Workspace */}
      <div className="grid flex-1 grid-cols-1 overflow-hidden lg:grid-cols-12">
        {/* LEFT — Parsed & Directed Script */}
        <div className="overflow-y-auto border-r border-[#ececea] px-6 py-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-[12px] font-medium uppercase tracking-[0.06em] text-[#8a8a86]">
                Parsed & Directed Script
              </h3>
              {scene.logline && (
                <p className="mt-0.5 text-[12.5px] text-[#6b6b68]">{scene.logline}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onAddBeat}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[#e6e6e4] bg-white px-3 py-1.5 text-[12px] font-medium text-[#141413] transition hover:bg-[#f4f4f3]"
            >
              <Plus className="h-3.5 w-3.5" /> Add beat
            </button>
          </div>

          {/* 1-Click Cast Roster Bar (swap a character's voice across every beat at once) */}
          {castRoster.length > 0 && (
            <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-[#ececea] bg-[#fafaf9] px-3 py-2">
              <span className="text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#8a8a86]">
                Cast
              </span>
              {castRoster.map((c) => (
                <label
                  key={c.name}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#e6e6e4] bg-white px-2.5 py-1 text-[11.5px]"
                >
                  <span className="font-medium text-[#141413]">{c.name}</span>
                  <span className="font-mono text-[10px] text-[#9c9c98]">({c.count})</span>
                  <select
                    value={c.voiceId}
                    onChange={(e) => onChangeCharacterVoice(c.name, e.target.value)}
                    className="max-w-[165px] cursor-pointer truncate bg-transparent text-[#4b603c] outline-none"
                  >
                    {config.voices.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} · {v.category}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          )}

          <div className="space-y-3.5 pb-10">
            {scene.beats.map((beat, idx) => {
              const charCount = beat.text.length;
              const overLimit = charCount > 500;
              const hasSlider = !!openSliders[beat.id];
              const bAudio = audioMap[beat.id];

              return (
                <div
                  key={beat.id}
                  className="rounded-[18px] border border-[#e8e8e6] bg-white p-4 transition hover:border-[#d8d8d4]"
                >
                  {/* Card Header */}
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#f4f4f3] font-mono text-[11px] font-medium text-[#5c5c59]">
                        {idx + 1}
                      </span>
                      <input
                        value={beat.speaker_name}
                        onChange={(e) => onUpdateBeat(beat.id, { speaker_name: e.target.value })}
                        className="w-[120px] bg-transparent text-[13.5px] font-medium text-[#141413] outline-none"
                      />
                      <select
                        value={beat.voice_id}
                        onChange={(e) => onUpdateBeat(beat.id, { voice_id: e.target.value })}
                        className="max-w-[190px] cursor-pointer truncate rounded-full border border-[#e8e8e6] bg-[#fafaf9] px-2.5 py-0.5 text-[11.5px] text-[#5c5c59] outline-none"
                      >
                        {config.voices.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.name} · {v.category}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center gap-1">
                      <span
                        className={`font-mono text-[11px] ${
                          overLimit
                            ? "font-medium text-[#b43c2c]"
                            : charCount > 420
                            ? "text-[#9a6b19]"
                            : "text-[#9c9c98]"
                        }`}
                      >
                        {charCount}/500
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setOpenSliders((p) => ({ ...p, [beat.id]: !p[beat.id] }))
                        }
                        title="Pace, pitch, loudness & pause"
                        className={`ml-1 flex h-7 w-7 items-center justify-center rounded-full transition ${
                          hasSlider
                            ? "bg-[#141413] text-white"
                            : "text-[#6b6b68] hover:bg-[#f4f4f3]"
                        }`}
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.6} />
                      </button>
                      {scene.beats.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onDeleteBeat(beat.id)}
                          title="Remove beat"
                          className="flex h-7 w-7 items-center justify-center rounded-full text-[#8a8a86] transition hover:bg-[#fdf5f3] hover:text-[#b43c2c]"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Emotion & Sound Tag Row */}
                  <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
                    <select
                      value={beat.emotion}
                      onChange={(e) => applyEmotion(beat, e.target.value)}
                      className="cursor-pointer rounded-full border border-[#dce4d3] bg-[#eef2e9] px-2.5 py-0.5 text-[11.5px] font-medium text-[#425833] outline-none"
                    >
                      {config.emotion_tags.map((em) => (
                        <option key={em.tag} value={em.tag}>
                          &lt;{em.tag}&gt; · {em.label}
                        </option>
                      ))}
                    </select>

                    {config.sound_tags.map((st) => {
                      const active = beat.text.includes(`[${st.tag}]`);
                      return (
                        <button
                          key={st.tag}
                          type="button"
                          onClick={() => toggleSound(beat, st.tag)}
                          className={`rounded-full border px-2 py-0.5 font-mono text-[10.5px] transition ${
                            active
                              ? "border-[#141413] bg-[#141413] text-white"
                              : "border-[#e8e8e6] bg-white text-[#6b6b68] hover:border-[#cfcfca]"
                          }`}
                        >
                          [{st.tag}]
                        </button>
                      );
                    })}
                  </div>

                  {/* Editable Directed Line */}
                  <textarea
                    rows={2}
                    value={beat.text}
                    onChange={(e) => onUpdateBeat(beat.id, { text: e.target.value })}
                    className="w-full resize-none rounded-xl border border-[#ececea] bg-[#fcfcfb] px-3 py-2 text-[14px] leading-relaxed text-[#141413] outline-none transition focus:border-[#c9c9c4] focus:bg-white"
                  />

                  {beat.gloss && (
                    <p className="mt-1.5 text-[11.5px] italic text-[#8a8a86]">
                      {beat.gloss}
                    </p>
                  )}

                  {/* Inline Rule Validator Badges */}
                  {beat.issues && beat.issues.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {beat.issues.map((iss, i) => (
                        <span
                          key={i}
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] ${
                            iss.level === "error"
                              ? "bg-[#fdf1ef] text-[#b43c2c]"
                              : iss.level === "warn"
                              ? "bg-[#fbf6ea] text-[#8a6012]"
                              : "bg-[#f4f4f3] text-[#6b6b68]"
                          }`}
                        >
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          {iss.message}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Optional Sliders */}
                  {hasSlider && (
                    <div className="mt-3 grid grid-cols-2 gap-3 rounded-xl bg-[#f7f7f6] p-3 text-[11.5px] sm:grid-cols-4">
                      <label className="flex flex-col gap-1">
                        <span className="flex justify-between text-[#6b6b68]">
                          <span>Pace</span>
                          <span className="font-mono text-[#141413]">{beat.pace}×</span>
                        </span>
                        <input
                          type="range"
                          min={0.5}
                          max={2.0}
                          step={0.05}
                          value={beat.pace}
                          onChange={(e) =>
                            onUpdateBeat(beat.id, { pace: Number(e.target.value) })
                          }
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="flex justify-between text-[#6b6b68]">
                          <span>Pitch</span>
                          <span className="font-mono text-[#141413]">{beat.pitch}</span>
                        </span>
                        <input
                          type="range"
                          min={-0.5}
                          max={0.5}
                          step={0.05}
                          value={beat.pitch}
                          onChange={(e) =>
                            onUpdateBeat(beat.id, { pitch: Number(e.target.value) })
                          }
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="flex justify-between text-[#6b6b68]">
                          <span>Loudness</span>
                          <span className="font-mono text-[#141413]">{beat.loudness}</span>
                        </span>
                        <input
                          type="range"
                          min={0.3}
                          max={2.0}
                          step={0.05}
                          value={beat.loudness}
                          onChange={(e) =>
                            onUpdateBeat(beat.id, { loudness: Number(e.target.value) })
                          }
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="flex justify-between text-[#6b6b68]">
                          <span>Pause after</span>
                          <span className="font-mono text-[#141413]">{beat.pause_ms}ms</span>
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={1500}
                          step={50}
                          value={beat.pause_ms}
                          onChange={(e) =>
                            onUpdateBeat(beat.id, { pause_ms: Number(e.target.value) })
                          }
                        />
                      </label>
                    </div>
                  )}

                  {/* Per-beat quick actions */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#f2f2f0] pt-2.5">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onRenderBeat(beat, 1)}
                        disabled={bAudio?.status === "rendering"}
                        className="inline-flex items-center gap-1 rounded-full bg-[#f4f4f3] px-2.5 py-1 text-[11.5px] font-medium text-[#141413] transition hover:bg-[#e9e9e7]"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${bAudio?.status === "rendering" ? "animate-spin" : ""}`}
                        />
                        Render beat
                      </button>
                      <button
                        type="button"
                        onClick={() => onRenderBeat(beat, 3)}
                        disabled={bAudio?.status === "rendering"}
                        className="inline-flex items-center gap-1 rounded-full border border-[#e6e6e4] bg-white px-2.5 py-1 text-[11.5px] text-[#5c5c59] transition hover:bg-[#f7f7f6]"
                      >
                        3 takes
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSendToLab(beat, "ab")}
                      className="text-[11.5px] font-medium text-[#4b603c] transition hover:underline"
                    >
                      Blind A/B →
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* RIGHT — Parallel Live Audio Stage */}
        <div className="flex flex-col overflow-hidden bg-[#fafaf9] lg:col-span-5">
          <div className="flex shrink-0 items-center justify-between border-b border-[#ececea] bg-[#fafaf9] px-6 py-3.5">
            <h3 className="text-[12px] font-medium uppercase tracking-[0.06em] text-[#8a8a86]">
              Parallel Audio Stage
            </h3>
            <span className="rounded-full bg-[#eef2e9] px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-[#4b603c]">
              {completedCount}/{scene.beats.length} ready
            </span>
          </div>
          <div className="flex-1 overflow-y-auto px-6 py-5">

          {/* Master Stitched Scene Card */}
          <div className="mb-5 rounded-[18px] border border-[#e6e6e4] bg-white p-4 shadow-[0_2px_10px_rgba(0,0,0,0.025)]">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div>
                <div className="text-[13.5px] font-medium text-[#141413]">
                  Master Scene (Lossless WAV)
                </div>
                <div className="text-[11.5px] text-[#8a8a86]">
                  {masterDuration ? `${masterDuration}s stitched with room pauses` : "Stitch approved takes into one export"}
                </div>
              </div>
              <button
                type="button"
                onClick={onStitchMaster}
                disabled={completedCount === 0 || masterLoading}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#141413] px-3 py-1.5 text-[11.5px] font-medium text-white transition hover:bg-[#2c2c2a] disabled:opacity-40"
              >
                {masterLoading ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Scissors className="h-3 w-3" />
                )}
                Stitch
              </button>
            </div>

            {masterUrl && (
              <div className="space-y-2.5">
                <AudioPlayer src={masterUrl} />
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] text-[#9c9c98]">
                    AI-generated voice — disclose before publishing.
                  </span>
                  <a
                    href={masterUrl}
                    download={`${scene.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.wav`}
                    className="inline-flex items-center gap-1 rounded-full border border-[#e6e6e4] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#141413] hover:bg-[#f4f4f3]"
                  >
                    <Download className="h-3 w-3" /> WAV
                  </a>
                </div>
              </div>
            )}
          </div>

          {/* Synced Beat Audio Cards */}
          <div className="space-y-3 pb-10">
            {scene.beats.map((beat, idx) => {
              const state = audioMap[beat.id] || {
                status: "idle",
                takes: [],
                selectedTake: 1,
              };
              const activeTake =
                state.takes.find((t) => t.take === state.selectedTake) ||
                state.takes.find((t) => t.ok);

              return (
                <div
                  key={beat.id}
                  className="rounded-[16px] border border-[#e8e8e6] bg-white p-3.5"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="font-mono text-[11px] text-[#9c9c98]">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <span className="truncate text-[13px] font-medium text-[#141413]">
                        {beat.speaker_name}
                      </span>
                      <span className="rounded-full bg-[#f4f4f3] px-2 py-0.5 font-mono text-[10px] text-[#6b6b68]">
                        {beat.emotion}
                      </span>
                    </div>

                    {state.status === "rendering" && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-[#6b6b68]">
                        <Loader2 className="h-3 w-3 animate-spin" /> generating
                      </span>
                    )}
                    {state.status === "queued" && (
                      <span className="text-[11px] text-[#9c9c98]">queued</span>
                    )}
                    {state.status === "done" && activeTake?.elapsed_sec !== undefined && (
                      <span className="inline-flex items-center gap-1 font-mono text-[10.5px] text-[#4b603c]">
                        <Check className="h-3 w-3" /> {activeTake.elapsed_sec}s
                      </span>
                    )}
                  </div>

                  {state.status === "error" && (
                    <div className="rounded-lg bg-[#fdf5f3] px-2.5 py-2 text-[11.5px] text-[#9e3326]">
                      {state.error || "Failed to generate audio."}
                    </div>
                  )}

                  {activeTake?.audio_url && (
                    <div className="space-y-2">
                      <AudioPlayer src={activeTake.audio_url} compact />

                      {/* Take picker if multi-take */}
                      {state.takes.length > 1 && (
                        <div className="flex flex-wrap items-center gap-1">
                          {state.takes.map((t) => (
                            <button
                              key={t.take}
                              type="button"
                              disabled={!t.ok}
                              onClick={() => onSelectTake(beat.id, t.take)}
                              className={`rounded-full border px-2 py-0.5 font-mono text-[10.5px] transition ${
                                t.take === state.selectedTake
                                  ? "border-[#141413] bg-[#141413] text-white"
                                  : "border-[#e6e6e4] bg-white text-[#5c5c59] hover:bg-[#f4f4f3]"
                              }`}
                            >
                              Take {t.take}
                              {t.elapsed_sec ? ` · ${t.elapsed_sec}s` : ""}
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[#8a8a86]">
                        <div className="flex flex-wrap items-center gap-1.5 font-mono">
                          {activeTake.estimated_inr !== undefined && (
                            <span>₹{activeTake.estimated_inr.toFixed(3)}</span>
                          )}
                          {activeTake.warnings && activeTake.warnings.length > 0 && (
                            <span className="rounded bg-[#fbf6ea] px-1.5 py-0.5 text-[#8a6012]">
                              {activeTake.warnings.length} warning
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onSendToLab(beat, "audit")}
                          className="font-sans font-medium text-[#5c5c59] hover:text-[#141413] hover:underline"
                        >
                          Audit STT
                        </button>
                      </div>
                    </div>
                  )}

                  {state.status === "idle" && (
                    <div className="text-[11.5px] text-[#a0a09b]">
                      Waiting to render — click “Render all” or “Render beat”.
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          </div>
        </div>
      </div>
    </div>
  );
}
