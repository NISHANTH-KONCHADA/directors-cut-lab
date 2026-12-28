import { useEffect, useState } from "react";
import {
  Activity,
  AudioLines,
  Clapperboard,
  FileDown,
  FlaskConical,
  Megaphone,
  Moon,
  PanelLeft,
  Plus,
  Scale,
  Sparkles,
  Sun,
  Users,
} from "lucide-react";
import type {
  AppConfig,
  Beat,
  BeatAudioState,
  PresetItem,
  SceneData,
} from "./types";
import { api } from "./api";
import { HomeComposer } from "./components/HomeComposer";
import { StudioView } from "./components/StudioView";
import { BetaLabView } from "./components/BetaLabView";
import { VoicesView } from "./components/VoicesView";
import { TelemetryView } from "./components/TelemetryView";

type ViewKey = "studio" | "voices" | "lab" | "telemetry";

function BrandMark({ dark }: { dark: boolean }) {
  const tile = dark ? "#efeee9" : "#141413";
  const fg = dark ? "#141413" : "#f4f4f2";
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      className="h-7 w-7"
      aria-hidden="true"
    >
      <rect x="2" y="2" width="60" height="60" rx="15" fill={tile} />
      <path
        d="M11 19V14.5C11 12.567 12.567 11 14.5 11H19M45 11H49.5C51.433 11 53 12.567 53 14.5V19M11 45V49.5C11 51.433 12.567 53 14.5 53H19M45 53H49.5C51.433 53 53 51.433 53 49.5V45"
        stroke={fg}
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <rect x="19.2" y="22.5" width="6.2" height="21" rx="3.1" fill={fg} />
      <rect x="28.9" y="16.5" width="6.2" height="31" rx="3.1" fill={fg} />
      <rect x="38.6" y="21" width="6.2" height="21" rx="3.1" fill={fg} />
      <line
        x1="17.5"
        y1="43.5"
        x2="46.2"
        y2="20.5"
        stroke={tile}
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <circle cx="47.4" cy="16.6" r="2.2" fill="#6b8e55" />
    </svg>
  );
}

export default function App() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [view, setView] = useState<ViewKey>("studio");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try {
      return localStorage.getItem("dcl-theme") === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });
  const [labTab, setLabTab] = useState<"ab" | "stress" | "audit">("ab");
  const [labSeedBeat, setLabSeedBeat] = useState<Beat | null>(null);

  // Composer state
  const [prompt, setPrompt] = useState("");
  const [format, setFormat] = useState("ad");
  const [duration, setDuration] = useState("30s");
  const [language, setLanguage] = useState("en-IN");
  const [castCount, setCastCount] = useState(2);
  const [preferredVoices, setPreferredVoices] = useState<string[]>([]);
  const [arc, setArc] = useState("auto");
  const [docContext, setDocContext] = useState("");
  const [docName, setDocName] = useState("");

  // Active scene state
  const [scene, setScene] = useState<SceneData | null>(null);
  const [audioMap, setAudioMap] = useState<Record<string, BeatAudioState>>({});
  const [directLoading, setDirectLoading] = useState(false);
  const [isRenderingAll, setIsRenderingAll] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [masterUrl, setMasterUrl] = useState<string | null>(null);
  const [masterDuration, setMasterDuration] = useState<number | null>(null);
  const [masterLoading, setMasterLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    try {
      localStorage.setItem("dcl-theme", theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    api
      .getConfig()
      .then((c) => setConfig(c))
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load API config."));
  }, []);

  const renderBeatsParallel = async (beatsToRender: Beat[]) => {
    setIsRenderingAll(true);
    setMasterUrl(null);
    setMasterDuration(null);
    setAudioMap((prev) => {
      const next = { ...prev };
      for (const b of beatsToRender) {
        next[b.id] = { status: "queued", takes: prev[b.id]?.takes || [], selectedTake: 1 };
      }
      return next;
    });

    try {
      await api.streamBeats(beatsToRender, true, (evt) => {
        if (evt.event === "beat_started" && evt.beat_id) {
          setAudioMap((prev) => ({
            ...prev,
            [evt.beat_id!]: {
              ...(prev[evt.beat_id!] || { takes: [], selectedTake: 1 }),
              status: "rendering",
            },
          }));
        } else if (evt.event === "beat_done" && evt.beat_id && evt.result) {
          const r = evt.result;
          setAudioMap((prev) => ({
            ...prev,
            [evt.beat_id!]: {
              status: r.ok ? "done" : "error",
              takes: r.ok ? [{ ...r, take: 1 }] : [],
              selectedTake: 1,
              error: r.error,
            },
          }));
        }
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Parallel rendering failed.");
    } finally {
      setIsRenderingAll(false);
    }
  };

  const handleGenerate = async () => {
    if (!prompt.trim() && !docContext.trim()) return;
    setError(null);
    setDirectLoading(true);
    try {
      const data = await api.direct({
        prompt,
        doc_context: docContext,
        format,
        duration,
        language_code: language,
        cast_count: castCount,
        arc,
        preferred_voices: preferredVoices.filter(Boolean).slice(0, castCount),
      });
      setScene(data);
      setAudioMap({});
      setMasterUrl(null);
      setMasterDuration(null);
      setView("studio");
      // Kick off parallel audio rendering right beside the parsed script!
      void renderBeatsParallel(data.beats);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not direct script.");
    } finally {
      setDirectLoading(false);
    }
  };

  const handlePreset = (p: PresetItem) => {
    setFormat(p.format);
    setDuration(p.duration);
    setLanguage(p.language);
    setCastCount(p.cast_count);
    setArc(p.arc);
    setPrompt(p.prompt);
    setDocContext("");
    setDocName("");
  };

  const handleRenderBeat = async (beat: Beat, takeCount: number) => {
    setError(null);
    setAudioMap((prev) => ({
      ...prev,
      [beat.id]: {
        ...(prev[beat.id] || { takes: [], selectedTake: 1 }),
        status: "rendering",
      },
    }));
    try {
      const res = await api.renderBeat(beat, takeCount, true);
      const firstOk = res.takes.find((t) => t.ok);
      setAudioMap((prev) => ({
        ...prev,
        [beat.id]: {
          status: firstOk ? "done" : "error",
          takes: res.takes,
          selectedTake: firstOk?.take || 1,
          error: firstOk ? undefined : res.takes[0]?.error || "Generation failed.",
        },
      }));
    } catch (err) {
      setAudioMap((prev) => ({
        ...prev,
        [beat.id]: {
          status: "error",
          takes: [],
          selectedTake: 1,
          error: err instanceof Error ? err.message : "Render failed.",
        },
      }));
    }
  };

  const handleStitch = async () => {
    if (!scene) return;
    setError(null);
    setMasterLoading(true);
    try {
      const clips = scene.beats
        .map((b) => {
          const st = audioMap[b.id];
          const take =
            st?.takes?.find((t) => t.take === st.selectedTake && t.ok) ||
            st?.takes?.find((t) => t.ok);
          return take?.filename ? { filename: take.filename, pause_ms: b.pause_ms } : null;
        })
        .filter((x): x is { filename: string; pause_ms: number } => x !== null);
      if (clips.length === 0) throw new Error("Render at least one beat first.");
      const res = await api.stitch(clips);
      setMasterUrl(res.audio_url);
      setMasterDuration(res.duration_sec);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Stitch failed.");
    } finally {
      setMasterLoading(false);
    }
  };

  const handleTranslate = async (targetLang: string, register: string) => {
    if (!scene) return;
    setError(null);
    setTranslating(true);
    try {
      const res = await api.translateBeats(scene.beats, targetLang, register);
      const updated: SceneData = {
        ...scene,
        language_code: targetLang,
        beats: res.beats,
      };
      setScene(updated);
      setMasterUrl(null);
      setMasterDuration(null);
      void renderBeatsParallel(updated.beats);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Translation failed.");
    } finally {
      setTranslating(false);
    }
  };

  const handleUpdateBeat = (beatId: string, patch: Partial<Beat>) => {
    setScene((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        beats: prev.beats.map((b) => (b.id === beatId ? { ...b, ...patch } : b)),
      };
    });
    if (patch.text !== undefined) {
      api
        .validateBeat(patch.text)
        .then((v) => {
          setScene((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              beats: prev.beats.map((b) =>
                b.id === beatId ? { ...b, issues: v.issues } : b
              ),
            };
          });
        })
        .catch(() => {});
    }
  };

  const handleChangeCharacterVoice = (speakerName: string, voiceId: string) => {
    setScene((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        beats: prev.beats.map((b) =>
          b.speaker_name === speakerName ? { ...b, voice_id: voiceId } : b
        ),
      };
    });
  };

  const handleAddBeat = () => {
    if (!scene || !config) return;
    const newId = `b_${Date.now()}`;
    const defaultVoice =
      config.voices.find((v) => v.lang === scene.language_code)?.id ||
      config.voices[0].id;
    setScene({
      ...scene,
      beats: [
        ...scene.beats,
        {
          id: newId,
          speaker_name: "Character",
          voice_id: defaultVoice,
          language_code: scene.language_code,
          emotion: "happy",
          sounds: [],
          text: "<happy>New line here.",
          pace: 1.0,
          pitch: 0.0,
          loudness: 1.0,
          pause_ms: 320,
          issues: [],
        },
      ],
    });
  };

  const handleDeleteBeat = (beatId: string) => {
    setScene((prev) => {
      if (!prev) return prev;
      return { ...prev, beats: prev.beats.filter((b) => b.id !== beatId) };
    });
  };

  const resetNewScene = () => {
    setScene(null);
    setAudioMap({});
    setMasterUrl(null);
    setMasterDuration(null);
    setError(null);
    setView("studio");
  };

  if (!config) {
    return (
      <div className="flex h-full items-center justify-center bg-white text-[13.5px] text-[#6b6b68]">
        {error ? `Failed to connect: ${error}` : "Loading Director's Cut Lab…"}
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full overflow-hidden bg-white text-[#141413]">
      {/* FAR-LEFT SLIM ICON RAIL (matches Sarvam Cowork reference) */}
      <aside className="flex w-[54px] shrink-0 flex-col items-center justify-between border-r border-[#ececea] bg-white py-3.5">
        <div className="flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={resetNewScene}
            title="Director's Cut Lab"
            className="mb-1 flex h-9 w-9 items-center justify-center rounded-xl transition hover:bg-[#f4f4f3]"
          >
            <BrandMark dark={theme === "dark"} />
          </button>

          {[
            { id: "studio", icon: Clapperboard, title: "Studio" },
            { id: "voices", icon: AudioLines, title: "Voices & Cast" },
            { id: "lab", icon: FlaskConical, title: "Beta Lab" },
            { id: "telemetry", icon: Activity, title: "Telemetry" },
          ].map(({ id, icon: Icon, title }) => {
            const active = view === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setView(id as ViewKey)}
                title={title}
                className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
                  active
                    ? "bg-[#eef2e9] text-[#4b603c]"
                    : "text-[#8c8c88] hover:bg-[#f4f4f3] hover:text-[#141413]"
                }`}
              >
                <Icon className="h-[18px] w-[18px]" strokeWidth={1.6} />
              </button>
            );
          })}
        </div>

        <div className="flex flex-col items-center gap-2.5">
          <button
            type="button"
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            className="flex h-8 w-8 items-center justify-center rounded-xl text-[#8c8c88] transition hover:bg-[#f4f4f3] hover:text-[#141413]"
          >
            {theme === "dark" ? (
              <Sun className="h-[16px] w-[16px]" strokeWidth={1.6} />
            ) : (
              <Moon className="h-[16px] w-[16px]" strokeWidth={1.6} />
            )}
          </button>

          <div
            title={
              config.status.latest_tts_configured && config.status.api_key_configured
                ? "API configured"
                : "Check .env configuration"
            }
            className="flex h-7 w-7 items-center justify-center rounded-full bg-[#f4f4f3] text-[10px] font-medium text-[#4b603c]"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                config.status.latest_tts_configured && config.status.api_key_configured
                  ? "bg-[#5a7d43]"
                  : "bg-[#c78d2e]"
              }`}
            />
          </div>
        </div>
      </aside>

      {/* SECONDARY CLEAN SIDEBAR */}
      {sidebarOpen && (
        <nav className="hidden w-[204px] shrink-0 flex-col justify-between border-r border-[#ececea] bg-white px-2.5 py-3.5 md:flex">
          <div>
            <div className="mb-4 flex items-center justify-between px-2">
              <span className="text-[16px] font-medium tracking-[-0.015em] text-[#141413]">
                Director&apos;s Cut
              </span>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-[#6b6b68] hover:bg-[#f4f4f3]"
                title="Collapse sidebar"
              >
                <PanelLeft className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>

            <button
              type="button"
              onClick={resetNewScene}
              className="mb-3 flex w-full items-center gap-2 rounded-full bg-[#f4f4f3] px-3.5 py-2 text-[13px] font-medium text-[#141413] transition hover:bg-[#eaeae8]"
            >
              <Plus className="h-4 w-4" strokeWidth={1.7} />
              New scene
            </button>

            <div className="space-y-0.5">
              {[
                { label: "Studio", icon: Sparkles, action: () => setView("studio"), active: view === "studio" },
                { label: "Voices & Cast", icon: Users, action: () => setView("voices"), active: view === "voices" },
                {
                  label: "Blind A/B Arena",
                  icon: Scale,
                  action: () => {
                    setLabTab("ab");
                    setView("lab");
                  },
                  active: view === "lab" && labTab === "ab",
                },
                {
                  label: "Fade & Persona Clash",
                  icon: FlaskConical,
                  action: () => {
                    setLabTab("stress");
                    setView("lab");
                  },
                  active: view === "lab" && labTab === "stress",
                },
                {
                  label: "Telemetry",
                  icon: Activity,
                  action: () => setView("telemetry"),
                  active: view === "telemetry",
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={item.action}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] transition ${
                      item.active
                        ? "bg-[#f4f4f3] font-medium text-[#141413]"
                        : "text-[#3f3f3c] hover:bg-[#f7f7f6]"
                    }`}
                  >
                    <Icon className="h-[16px] w-[16px] text-[#5c5c59]" strokeWidth={1.55} />
                    {item.label}
                  </button>
                );
              })}

              <a
                href="/api/feedback-export"
                download="directors-cut-beta-feedback.md"
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] text-[#3f3f3c] transition hover:bg-[#f7f7f6]"
              >
                <FileDown className="h-[16px] w-[16px] text-[#5c5c59]" strokeWidth={1.55} />
                Feedback Export
              </a>
            </div>
          </div>

          <div className="flex items-center justify-between px-2 pt-3">
            <span className="inline-flex items-center gap-2 text-[12.5px] text-[#3f3f3c]">
              <Megaphone className="h-3.5 w-3.5 text-[#5c5c59]" strokeWidth={1.55} />
              Beta Testers
            </span>
            <span className="rounded-full bg-[#e6f0df] px-2 py-0.5 text-[10.5px] font-medium text-[#4b603c]">
              Live
            </span>
          </div>
        </nav>
      )}

      {/* MAIN AIRY CANVAS */}
      <main className="relative flex-1 overflow-y-auto bg-white">
        {!sidebarOpen && (
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            title="Expand sidebar"
            className="absolute left-4 top-3.5 z-10 hidden h-8 w-8 items-center justify-center rounded-lg border border-[#e8e8e6] bg-white text-[#6b6b68] hover:bg-[#f4f4f3] md:flex"
          >
            <PanelLeft className="h-4 w-4" strokeWidth={1.5} />
          </button>
        )}

        {view === "studio" && !scene && (
          <HomeComposer
            config={config}
            prompt={prompt}
            setPrompt={setPrompt}
            format={format}
            setFormat={setFormat}
            duration={duration}
            setDuration={setDuration}
            language={language}
            setLanguage={setLanguage}
            castCount={castCount}
            setCastCount={setCastCount}
            preferredVoices={preferredVoices}
            setPreferredVoices={setPreferredVoices}
            arc={arc}
            setArc={setArc}
            docContext={docContext}
            docName={docName}
            onDocLoaded={(name, text) => {
              setDocName(name);
              setDocContext(text);
            }}
            onClearDoc={() => {
              setDocName("");
              setDocContext("");
            }}
            loading={directLoading}
            error={error}
            onGenerate={handleGenerate}
            onSelectPreset={handlePreset}
          />
        )}

        {view === "studio" && scene && (
          <StudioView
            config={config}
            scene={scene}
            setScene={setScene}
            audioMap={audioMap}
            isRenderingAll={isRenderingAll}
            masterUrl={masterUrl}
            masterDuration={masterDuration}
            masterLoading={masterLoading}
            translating={translating}
            error={error}
            onBackHome={resetNewScene}
            onRenderAll={() => void renderBeatsParallel(scene.beats)}
            onRenderBeat={handleRenderBeat}
            onSelectTake={(beatId, takeNum) =>
              setAudioMap((prev) => ({
                ...prev,
                [beatId]: { ...prev[beatId], selectedTake: takeNum },
              }))
            }
            onStitchMaster={handleStitch}
            onTranslate={handleTranslate}
            onUpdateBeat={handleUpdateBeat}
            onChangeCharacterVoice={handleChangeCharacterVoice}
            onAddBeat={handleAddBeat}
            onDeleteBeat={handleDeleteBeat}
            onSendToLab={(beat, t = "ab") => {
              setLabSeedBeat(beat);
              setLabTab(t);
              setView("lab");
            }}
          />
        )}

        {view === "voices" && <VoicesView config={config} />}

        {view === "lab" && (
          <BetaLabView
            config={config}
            scene={scene}
            audioMap={audioMap}
            initialTab={labTab}
            seedBeat={labSeedBeat}
          />
        )}

        {view === "telemetry" && <TelemetryView />}
      </main>
    </div>
  );
}
