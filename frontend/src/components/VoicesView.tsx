import { useMemo, useState } from "react";
import { Loader2, Volume2 } from "lucide-react";
import type { AppConfig, VoiceArchetype } from "../types";
import { api } from "../api";
import { AudioPlayer } from "./AudioPlayer";

interface VoicesViewProps {
  config: AppConfig;
}

const SAMPLE_BY_LANG: Record<string, string> = {
  "en-IN": "<happy>Welcome back! [LAUGH] Let's make this scene unforgettable.",
  "hi-IN": "<happy>नमस्ते! [LAUGH] आज की कहानी सच में खास होने वाली है।",
  "te-IN": "<happy>మీరు తిరిగి వచ్చారు! [LAUGH] ఈ సన్నివేశం అద్భుతంగా ఉంటుంది.",
  "ta-IN": "<happy>வணக்கம்! [LAUGH] இந்தக் கதை மிகவும் சிறப்பாக இருக்கப் போகிறது.",
  "kn-IN": "<happy>ನಮಸ್ಕಾರ! [LAUGH] ಈ ಕಥೆ ನಿಜವಾಗಿಯೂ ವಿಶೇಷವಾಗಿರಲಿದೆ.",
  "mr-IN": "<happy>नमस्कार! [LAUGH] आजची गोष्ट खूप खास असणार आहे.",
  "bn-IN": "<happy>নমস্কার! [LAUGH] আজকের গল্পটা সত্যিই অসাধারণ হবে।",
  "pa-IN": "<happy>ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ! [LAUGH] ਅੱਜ ਦੀ ਕਹਾਣੀ ਬਹੁਤ ਖ਼ਾਸ ਹੋਣ ਵਾਲੀ ਹੈ।",
};

export function VoicesView({ config }: VoicesViewProps) {
  const [filterCat, setFilterCat] = useState("All");
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const categories = useMemo(() => {
    const set = new Set(config.voices.map((v) => v.category));
    return ["All", ...Array.from(set)];
  }, [config.voices]);

  const filtered = useMemo(
    () =>
      filterCat === "All"
        ? config.voices
        : config.voices.filter((v) => v.category === filterCat),
    [config.voices, filterCat]
  );

  const previewVoice = async (v: VoiceArchetype) => {
    setError(null);
    setLoadingId(v.id);
    try {
      const sample = SAMPLE_BY_LANG[v.lang] || SAMPLE_BY_LANG["en-IN"];
      const res = await api.renderBeat(
        {
          id: `pv_${v.id}`,
          speaker_name: v.name,
          voice_id: v.id,
          language_code: v.lang,
          emotion: "happy",
          sounds: ["LAUGH"],
          text: sample,
          pace: 1.0,
          pitch: 0.0,
          loudness: 1.0,
          pause_ms: 250,
          issues: [],
        },
        1,
        true
      );
      const take = res.takes[0];
      if (!take?.ok || !take.audio_url) {
        throw new Error(take?.error || "Preview failed");
      }
      setPreviews((prev) => ({ ...prev, [v.id]: take.audio_url! }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not preview voice.");
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1040px] px-8 py-10">
      <div className="mb-7">
        <h2 className="font-serif text-[32px] font-normal tracking-[-0.02em] text-[#141413]">
          Voices & Cast
        </h2>
        <p className="mt-1 text-[13.5px] text-[#6b6b68]">
          Curated archetypes supported on {config.latest_tts_label}. Regional Odia and Malayalam scripts work with any listed voice by setting <code className="rounded bg-[#f4f4f3] px-1 py-0.5 font-mono text-[11px]">language_code</code>.
        </p>
      </div>

      <div className="mb-6 flex flex-wrap gap-1.5">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setFilterCat(cat)}
            className={`rounded-full border px-3 py-1.5 text-[12px] font-medium transition ${
              filterCat === cat
                ? "border-[#141413] bg-[#141413] text-white"
                : "border-[#e8e8e6] bg-white text-[#5c5c59] hover:border-[#d4d4d0] hover:text-[#141413]"
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-[#eed4d0] bg-[#fdf5f3] px-4 py-2.5 text-[12.5px] text-[#9e3326]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((v) => (
          <div
            key={v.id}
            className="flex flex-col justify-between rounded-[18px] border border-[#eaeae8] bg-white p-4 transition hover:border-[#d4d4d0]"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[14px] font-medium text-[#141413]">{v.name}</div>
                  <div className="mt-0.5 text-[12px] text-[#6b6b68]">{v.style}</div>
                </div>
                <span className="shrink-0 rounded-full bg-[#eef2e9] px-2 py-0.5 font-mono text-[10px] font-medium text-[#4b603c]">
                  {v.lang}
                </span>
              </div>
              <div className="mt-2.5 font-mono text-[10.5px] text-[#9c9c98]">{v.id}</div>
            </div>

            <div className="mt-4">
              {previews[v.id] ? (
                <AudioPlayer src={previews[v.id]} compact />
              ) : (
                <button
                  type="button"
                  onClick={() => previewVoice(v)}
                  disabled={loadingId === v.id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#e6e6e4] bg-[#f8f8f7] px-3 py-1.5 text-[12px] font-medium text-[#141413] transition hover:bg-[#efefed]"
                >
                  {loadingId === v.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                  )}
                  Audition
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
