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
  const [openCues, setOpenCues] = useState<Record<string, boolean>>({});

  const completedCount = scene.beats.filter((b) => audioMap[b.id]?.status === "done").length;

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
      {/* Compact Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ececea] bg-white px-5 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBackHome}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#6b6b68] transition hover:bg-[#f4f4f3] hover:text-[#141413]"
            title="Back to composer"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.6} />
          </button>
          <div className="min-w-0">
            <input
              value={scene.title}
              onChange={(e) => setScene({ ...scene, title: e.target.value })}
              className="w-full min-w-[160px] truncate bg-transparent font-serif text-[19px] leading-tight text-[#141413] outline-none"
            />
            <div className="flex items-center gap-1.5 text-[11px] text-[#8a8a86]">
              <span>{config.formats.find((f) => f.id === scene.format)?.short || scene.format}</span>
              <span>·</span>
              <span>{scene.beats.length} beats</span>
              <span>·</span>
              <span className="font-mono">{scene.language_code}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1 rounded-full border border-[#e6e6e4] bg-[#fafaf9] px-2 py-0.5 text-[11.5px]">
            <Languages className="h-3 w-3 text-[#6b6b68]" strokeWidth={1.6} />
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
              className="ml-0.5 rounded-full bg-white px-2 py-0.5 text-[10.5px] font-medium text-[#141413] ring-1 ring-[#e2e2df] transition hover:bg-[#f4f4f3]"
            >
              {translating ? "…" : "Adapt"}
            </button>
          </div>

          <button
            type="button"
            onClick={onRenderAll}
            disabled={isRenderingAll}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#141413] px-3.5 py-1 text-[12px] font-medium text-white transition hover:bg-[#2c2c2a] disabled:opacity-60"
          >
            {isRenderingAll ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Sparkles className="h-3 w-3" strokeWidth={1.6} />
            )}
            {isRenderingAll ? `${completedCount}/${scene.beats.length}` : "Render all"}
          </button>

          <button
            type="button"
            onClick={() => scene.beats[0] && onSendToLab(scene.beats[0], "ab")}
            className="inline-flex items-center gap-1 rounded-full border border-[#dce4d3] bg-[#eef2e9] px-3 py-1 text-[12px] font-medium text-[#425833] transition hover:bg-[#e3ebda]"
          >
            <FlaskConical className="h-3 w-3" strokeWidth={1.6} />
            Lab
          </button>
        </div>
      </div>

      {error && (
        <div className="mx-5 mt-3 rounded-lg border border-[#eed4d0] bg-[#fdf5f3] px-3 py-2 text-[12px] text-[#9e3326]">
          {error}
        </div>
      )}

      {/* Compact Parallel Split Workspace */}
      <div className="grid flex-1 grid-cols-1 overflow-hidden lg:grid-cols-12">
        {/* LEFT — Parsed Script */}
        <div className="overflow-y-auto border-r border-[#ececea] px-5 py-4 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#8a8a86]">
                Script
              </span>
              <span className="truncate text-[11px] text-[#a0a09b]">
                Tags direct emotion — they aren&apos;t spoken aloud.
              </span>
            </div>
            <button
              type="button"
              onClick={onAddBeat}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[#e6e6e4] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#141413] transition hover:bg-[#f4f4f3]"
            >
              <Plus className="h-3 w-3" /> Add beat
            </button>
          </div>

          {/* Slim 1-Click Cast Bar */}
          {castRoster.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-1.5">
              {castRoster.map((c) => (
                <label
                  key={c.name}
                  className="inline-flex items-center gap-1 rounded-full border border-[#e8e8e6] bg-[#fafaf9] px-2.5 py-0.5 text-[11px]"
                >
                  <span className="font-medium text-[#141413]">{c.name}</span>
                  <span className="font-mono text-[10px] text-[#9c9c98]">{c.count}</span>
                  <select
                    value={c.voiceId}
                    onChange={(e) => onChangeCharacterVoice(c.name, e.target.value)}
                    className="max-w-[130px] cursor-pointer truncate bg-transparent text-[#4b603c] outline-none"
                  >
                    {config.voices.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} · {v.lang.slice(0, 2).toUpperCase()}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          )}

          <div className="space-y-2.5 pb-8">
            {scene.beats.map((beat, idx) => {
              const charCount = beat.text.length;
              const overLimit = charCount > 500;
              const hasSlider = !!openSliders[beat.id];
              const showCues = !!openCues[beat.id];
              const activeSounds = config.sound_tags.filter((st) =>
                beat.text.includes(`[${st.tag}]`)
              );
              const bAudio = audioMap[beat.id];

              return (
                <div
                  key={beat.id}
                  className="rounded-[14px] border border-[#e8e8e6] bg-white px-3.5 py-3 transition hover:border-[#d8d8d4]"
                >
                  {/* Minimal Single-Row Header */}
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="font-mono text-[10.5px] text-[#9c9c98]">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <input
                        value={beat.speaker_name}
                        onChange={(e) => onUpdateBeat(beat.id, { speaker_name: e.target.value })}
                        className="w-[88px] truncate bg-transparent text-[12.5px] font-medium text-[#141413] outline-none"
                      />
                      <select
                        value={beat.emotion}
                        onChange={(e) => applyEmotion(beat, e.target.value)}
                        className="cursor-pointer rounded-full bg-[#eef2e9] px-2 py-0.5 text-[10.5px] font-medium text-[#425833] outline-none"
                      >
                        {config.emotion_tags.map((em) => (
                          <option key={em.tag} value={em.tag}>
                            {em.label}
                          </option>
                        ))}
                      </select>

                      {activeSounds.map((st) => (
                        <button
                          key={st.tag}
                          type="button"
                          onClick={() => toggleSound(beat, st.tag)}
                          title="Click to remove cue"
                          className="rounded-full bg-[#141413] px-1.5 py-0.5 font-mono text-[9.5px] text-white"
                        >
                          {st.tag.toLowerCase()} ×
                        </button>
                      ))}

                      <button
                        type="button"
                        onClick={() => setOpenCues((p) => ({ ...p, [beat.id]: !p[beat.id] }))}
                        className="rounded-full px-1.5 py-0.5 text-[10.5px] text-[#8a8a86] transition hover:bg-[#f4f4f3] hover:text-[#141413]"
                      >
                        {showCues ? "Done" : "+ cue"}
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      <span
                        className={`font-mono text-[10px] ${
                          overLimit ? "font-medium text-[#b43c2c]" : "text-[#a0a09b]"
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
                        className={`flex h-6 w-6 items-center justify-center rounded-full transition ${
                          hasSlider
                            ? "bg-[#141413] text-white"
                            : "text-[#8a8a86] hover:bg-[#f4f4f3] hover:text-[#141413]"
                        }`}
                      >
                        <SlidersHorizontal className="h-3 w-3" strokeWidth={1.6} />
                      </button>
                      {scene.beats.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onDeleteBeat(beat.id)}
                          title="Remove beat"
                          className="flex h-6 w-6 items-center justify-center rounded-full text-[#9c9c98] transition hover:bg-[#fdf5f3] hover:text-[#b43c2c]"
                        >
                          <Trash2 className="h-3 w-3" strokeWidth={1.6} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Optional Sound Cue Picker (hidden unless clicked) */}
                  {showCues && (
                    <div className="mb-2 flex flex-wrap items-center gap-1">
                      {config.sound_tags.map((st) => {
                        const active = beat.text.includes(`[${st.tag}]`);
                        return (
                          <button
                            key={st.tag}
                            type="button"
                            onClick={() => toggleSound(beat, st.tag)}
                            className={`rounded-full border px-2 py-0.5 font-mono text-[10px] transition ${
                              active
                                ? "border-[#141413] bg-[#141413] text-white"
                                : "border-[#e8e8e6] bg-[#fafaf9] text-[#6b6b68] hover:border-[#cfcfca]"
                            }`}
                          >
                            {st.tag}
                          </button>
                        );
                      })}
                      <select
                        value={beat.voice_id}
                        onChange={(e) => onUpdateBeat(beat.id, { voice_id: e.target.value })}
                        className="ml-auto max-w-[160px] cursor-pointer truncate rounded-full border border-[#e8e8e6] bg-[#fafaf9] px-2 py-0.5 text-[10.5px] text-[#5c5c59] outline-none"
                      >
                        {config.voices.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.name} · {v.category}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Clean Compact Line Editor */}
                  <textarea
                    rows={2}
                    value={beat.text}
                    onChange={(e) => onUpdateBeat(beat.id, { text: e.target.value })}
                    className="w-full resize-none rounded-lg border border-[#f0f0ee] bg-[#fcfcfb] px-2.5 py-1.5 text-[13px] leading-relaxed text-[#141413] outline-none transition focus:border-[#d0d0cb] focus:bg-white"
                  />

                  {beat.gloss && (
                    <p className="mt-1 text-[11px] text-[#9c9c98]">{beat.gloss}</p>
                  )}

                  {beat.issues && beat.issues.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {beat.issues.map((iss, i) => (
                        <span
                          key={i}
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] ${
                            iss.level === "error"
                              ? "bg-[#fdf1ef] text-[#b43c2c]"
                              : iss.level === "warn"
                              ? "bg-[#fbf6ea] text-[#8a6012]"
                              : "bg-[#f4f4f3] text-[#6b6b68]"
                          }`}
                        >
                          <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                          {iss.message}
                        </span>
                      ))}
                    </div>
                  )}

                  {hasSlider && (
                    <div className="mt-2.5 grid grid-cols-2 gap-2.5 rounded-lg bg-[#f7f7f6] p-2.5 text-[10.5px] sm:grid-cols-4">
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
                          <span>Pause</span>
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

                  {/* Minimal Footer Actions */}
                  <div className="mt-2 flex items-center justify-between text-[11px]">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onRenderBeat(beat, 1)}
                        disabled={bAudio?.status === "rendering"}
                        className="inline-flex items-center gap-1 text-[#5c5c59] transition hover:text-[#141413]"
                      >
                        <RefreshCw
                          className={`h-2.5 w-2.5 ${bAudio?.status === "rendering" ? "animate-spin" : ""}`}
                        />
                        Render
                      </button>
                      <span className="text-[#d8d8d4]">·</span>
                      <button
                        type="button"
                        onClick={() => onRenderBeat(beat, 3)}
                        disabled={bAudio?.status === "rendering"}
                        className="text-[#5c5c59] transition hover:text-[#141413]"
                      >
                        3 takes
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSendToLab(beat, "ab")}
                      className="font-medium text-[#4b603c] transition hover:underline"
                    >
                      A/B →
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* RIGHT — Compact Audio Stage */}
        <div className="flex flex-col overflow-hidden bg-[#fafaf9] lg:col-span-5">
          <div className="flex shrink-0 items-center justify-between border-b border-[#ececea] bg-[#fafaf9] px-5 py-2.5">
            <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#8a8a86]">
              Audio
            </span>
            <span className="font-mono text-[10.5px] text-[#4b603c]">
              {completedCount}/{scene.beats.length} ready
            </span>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-4">
            {/* Compact Master WAV Card */}
            <div className="mb-3.5 rounded-[14px] border border-[#e6e6e4] bg-white p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-[#141413]">
                    Master WAV
                  </div>
                  <div className="text-[11px] text-[#8a8a86]">
                    {masterDuration ? `${masterDuration}s stitched` : "Combine takes"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onStitchMaster}
                  disabled={completedCount === 0 || masterLoading}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#141413] px-3 py-1 text-[11px] font-medium text-white transition hover:bg-[#2c2c2a] disabled:opacity-40"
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
                <div className="mt-2.5 space-y-2">
                  <AudioPlayer src={masterUrl} compact />
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-[#9c9c98]">
                      AI-generated — disclose before publishing.
                    </span>
                    <a
                      href={masterUrl}
                      download={`${scene.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.wav`}
                      className="inline-flex items-center gap-1 rounded-full border border-[#e6e6e4] bg-white px-2 py-0.5 text-[10.5px] font-medium text-[#141413] hover:bg-[#f4f4f3]"
                    >
                      <Download className="h-2.5 w-2.5" /> WAV
                    </a>
                  </div>
                </div>
              )}
            </div>

            {/* Slim Beat Audio Cards */}
            <div className="space-y-2 pb-8">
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
                    className="rounded-[12px] border border-[#e8e8e6] bg-white px-3 py-2.5"
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="font-mono text-[10px] text-[#9c9c98]">
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        <span className="truncate text-[12.5px] font-medium text-[#141413]">
                          {beat.speaker_name}
                        </span>
                      </div>

                      {state.status === "rendering" && (
                        <Loader2 className="h-3 w-3 animate-spin text-[#6b6b68]" />
                      )}
                      {state.status === "queued" && (
                        <span className="text-[10.5px] text-[#9c9c98]">queued</span>
                      )}
                      {state.status === "done" && activeTake?.elapsed_sec !== undefined && (
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#4b603c]">
                          <Check className="h-2.5 w-2.5" /> {activeTake.elapsed_sec}s
                        </span>
                      )}
                    </div>

                    {state.status === "error" && (
                      <div className="rounded-lg bg-[#fdf5f3] px-2 py-1.5 text-[11px] text-[#9e3326]">
                        {state.error || "Failed to generate audio."}
                      </div>
                    )}

                    {activeTake?.audio_url && (
                      <div className="space-y-1.5">
                        <AudioPlayer src={activeTake.audio_url} compact />

                        {state.takes.length > 1 && (
                          <div className="flex flex-wrap items-center gap-1">
                            {state.takes.map((t) => (
                              <button
                                key={t.take}
                                type="button"
                                disabled={!t.ok}
                                onClick={() => onSelectTake(beat.id, t.take)}
                                className={`rounded-full px-2 py-0.5 font-mono text-[10px] transition ${
                                  t.take === state.selectedTake
                                    ? "bg-[#141413] text-white"
                                    : "bg-[#f4f4f3] text-[#5c5c59] hover:bg-[#e9e9e7]"
                                }`}
                              >
                                T{t.take}
                              </button>
                            ))}
                          </div>
                        )}

                        <div className="flex items-center justify-between text-[10px] text-[#8a8a86]">
                          <span className="font-mono">
                            {activeTake.estimated_inr !== undefined
                              ? `₹${activeTake.estimated_inr.toFixed(3)}`
                              : ""}
                            {activeTake.warnings && activeTake.warnings.length > 0
                              ? ` · ${activeTake.warnings.length} warn`
                              : ""}
                          </span>
                          <button
                            type="button"
                            onClick={() => onSendToLab(beat, "audit")}
                            className="font-sans text-[#6b6b68] hover:text-[#141413] hover:underline"
                          >
                            Audit
                          </button>
                        </div>
                      </div>
                    )}

                    {state.status === "idle" && (
                      <div className="text-[11px] text-[#a0a09b]">Ready to render</div>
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
