import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  Loader2,
  Scale,
  ScanText,
  Sparkles,
} from "lucide-react";
import type {
  ABReveal,
  ABStats,
  AppConfig,
  AuditResult,
  Beat,
  BeatAudioState,
  SceneData,
  TakeResult,
} from "../types";
import { api } from "../api";
import { AudioPlayer } from "./AudioPlayer";

interface BetaLabViewProps {
  config: AppConfig;
  scene: SceneData | null;
  audioMap: Record<string, BeatAudioState>;
  initialTab?: "ab" | "stress" | "audit";
  seedBeat?: Beat | null;
}

export function BetaLabView({
  config,
  scene,
  audioMap,
  initialTab = "ab",
  seedBeat = null,
}: BetaLabViewProps) {
  const [tab, setTab] = useState<"ab" | "stress" | "audit">(initialTab);
  const [text, setText] = useState(
    seedBeat?.text || "<fear>The door... it's open. [SIGH] I locked it five minutes ago!"
  );
  const [lang, setLang] = useState(seedBeat?.language_code || "en-IN");
  const [speaker, setSpeaker] = useState(seedBeat?.voice_id || "rustom_en_suspense");
  const [error, setError] = useState<string | null>(null);

  // Blind A/B state
  const [abLoading, setAbLoading] = useState(false);
  const [abMatch, setAbMatch] = useState<{
    match_id: string;
    text: string;
    voice_a: { label: string; audio_url: string; duration_sec?: number };
    voice_b: { label: string; audio_url: string; duration_sec?: number };
  } | null>(null);
  const [abReveal, setAbReveal] = useState<ABReveal | null>(null);
  const [abStats, setAbStats] = useState<ABStats | null>(null);

  // Stress tests state
  const [fadeLoading, setFadeLoading] = useState(false);
  const [fadeResult, setFadeResult] = useState<{
    combined_chars: number;
    one_shot: TakeResult;
    split_stitched: { audio_url: string; duration_sec: number } | null;
    split_count: number;
  } | null>(null);

  const [clashLoading, setClashLoading] = useState(false);
  const [clashItems, setClashItems] = useState<
    Array<TakeResult & { speaker: string; name: string; category: string }>
  >([]);

  // Round-trip audit state
  const [selectedClipKey, setSelectedClipKey] = useState<string>("");
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditRes, setAuditRes] = useState<AuditResult | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (seedBeat) {
      setText(seedBeat.text);
      setLang(seedBeat.language_code);
      setSpeaker(seedBeat.voice_id);
    }
  }, [seedBeat]);

  useEffect(() => {
    api.abStats().then(setAbStats).catch(() => {});
  }, []);

  const renderedClips = (scene?.beats || []).flatMap((b) => {
    const state = audioMap[b.id];
    const take = state?.takes?.find((t) => t.take === state.selectedTake) || state?.takes?.find((t) => t.ok);
    if (!take?.filename) return [];
    return [{ key: `${b.id}::${take.filename}`, label: `${b.speaker_name} — ${b.text.slice(0, 48)}`, beat: b, filename: take.filename, url: take.audio_url! }];
  });

  useEffect(() => {
    if (!selectedClipKey && renderedClips.length > 0) {
      setSelectedClipKey(renderedClips[0].key);
    }
  }, [renderedClips.length]);

  const runBlindAB = async () => {
    setError(null);
    setAbReveal(null);
    setAbLoading(true);
    try {
      const m = await api.blindAB({ text, language_code: lang, speaker });
      setAbMatch(m);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run Blind A/B.");
    } finally {
      setAbLoading(false);
    }
  };

  const castVote = async (choice: "A" | "B" | "tie") => {
    if (!abMatch) return;
    setError(null);
    try {
      const rev = await api.blindVote(abMatch.match_id, choice);
      setAbReveal(rev);
      setAbStats(rev.stats);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record vote.");
    }
  };

  const runFadeCheck = async () => {
    setError(null);
    setFadeLoading(true);
    try {
      const beatsToUse: Beat[] =
        scene && scene.beats.length >= 2
          ? scene.beats.slice(0, 4)
          : [
              {
                id: "f1",
                speaker_name: "Narrator",
                voice_id: speaker,
                language_code: lang,
                emotion: "whisper",
                sounds: [],
                text: "<whisper>Don't turn around... someone is standing near the stairs.",
                pace: 1.0,
                pitch: 0,
                loudness: 1.0,
                pause_ms: 260,
                issues: [],
              },
              {
                id: "f2",
                speaker_name: "Narrator",
                voice_id: speaker,
                language_code: lang,
                emotion: "whisper",
                sounds: ["SIGH"],
                text: "<whisper>Wait... did you hear that? Keep your voice down! [SIGH]",
                pace: 1.0,
                pitch: 0,
                loudness: 1.0,
                pause_ms: 260,
                issues: [],
              },
              {
                id: "f3",
                speaker_name: "Narrator",
                voice_id: speaker,
                language_code: lang,
                emotion: "fear",
                sounds: [],
                text: "<fear>No, no... the lights just went out. Stay right beside me!",
                pace: 1.0,
                pitch: 0,
                loudness: 1.0,
                pause_ms: 260,
                issues: [],
              },
            ];
      const res = await api.fadeCheck(beatsToUse);
      setFadeResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Fade test failed.");
    } finally {
      setFadeLoading(false);
    }
  };

  const runPersonaClash = async () => {
    setError(null);
    setClashLoading(true);
    try {
      const res = await api.personaClash(text, lang);
      setClashItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Persona clash failed.");
    } finally {
      setClashLoading(false);
    }
  };

  const runAudit = async () => {
    const clip = renderedClips.find((c) => c.key === selectedClipKey);
    if (!clip) {
      setError("Render at least one beat in Studio first.");
      return;
    }
    setError(null);
    setAuditLoading(true);
    try {
      const res = await api.roundtripAudit(clip.filename, clip.beat.text, clip.beat.language_code);
      setAuditRes(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Round-trip audit failed.");
    } finally {
      setAuditLoading(false);
    }
  };

  const totalVotes = abStats?.total_votes || 0;
  const latestPct = totalVotes ? Math.round(((abStats?.latest_wins || 0) / totalVotes) * 100) : 0;

  return (
    <div className="mx-auto w-full max-w-[980px] px-8 py-10">
      <div className="mb-6">
        <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-[#eef2e9] px-2.5 py-0.5 text-[11px] font-medium text-[#4b603c]">
          <FlaskConical className="h-3 w-3" /> Can It Act? — Beta Testers Lab
        </div>
        <h2 className="font-serif text-[34px] font-normal tracking-[-0.02em] text-[#141413]">
          Put every line on trial.
        </h2>
        <p className="mt-1 text-[13.5px] text-[#6b6b68]">
          Blind compare {config.latest_tts_label} vs {config.flash_tts_label}, stress-test emotion fade and mismatched personas, and audit pronunciation with Saaras STT.
        </p>
      </div>

      {/* Tabs */}
      <div className="mb-6 inline-flex rounded-full border border-[#e8e8e6] bg-[#f7f7f6] p-1">
        {[
          { id: "ab", label: "Blind A/B Arena", icon: Scale },
          { id: "stress", label: "Fade & Persona Clash", icon: Sparkles },
          { id: "audit", label: "Saaras STT Audit", icon: ScanText },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id as "ab" | "stress" | "audit")}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[12.5px] font-medium transition ${
              tab === id
                ? "bg-white text-[#141413] shadow-xs"
                : "text-[#6b6b68] hover:text-[#141413]"
            }`}
          >
            <Icon className="h-3.5 w-3.5" strokeWidth={1.6} />
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div className="mb-5 rounded-xl border border-[#eed4d0] bg-[#fdf5f3] px-4 py-2.5 text-[12.5px] text-[#9e3326]">
          {error}
        </div>
      )}

      {/* Shared Test Line Box (for A/B & Persona Clash) */}
      {(tab === "ab" || tab === "stress") && (
        <div className="mb-6 rounded-[20px] bg-[#f4f4f3] p-1.5">
          <div className="rounded-[15px] border border-[#e6e6e4] bg-white p-4">
            <div className="mb-2.5 flex flex-wrap items-center gap-2 text-[12px]">
              <select
                value={lang}
                onChange={(e) => setLang(e.target.value)}
                className="cursor-pointer rounded-full border border-[#e6e6e4] bg-[#fafaf9] px-2.5 py-1 font-medium text-[#141413] outline-none"
              >
                {config.languages.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name}
                  </option>
                ))}
              </select>
              <select
                value={speaker}
                onChange={(e) => setSpeaker(e.target.value)}
                className="cursor-pointer rounded-full border border-[#e6e6e4] bg-[#fafaf9] px-2.5 py-1 text-[#5c5c59] outline-none"
              >
                {config.voices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} · {v.category}
                  </option>
                ))}
              </select>
              <span className="ml-auto font-mono text-[11px] text-[#9c9c98]">
                {text.length}/500
              </span>
            </div>
            <textarea
              rows={2}
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="w-full resize-none bg-transparent text-[14.5px] leading-relaxed text-[#141413] outline-none"
            />
          </div>
        </div>
      )}

      {/* TAB 1: BLIND A/B */}
      {tab === "ab" && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={runBlindAB}
              disabled={abLoading || !text.trim()}
              className="inline-flex items-center gap-2 rounded-full bg-[#141413] px-5 py-2 text-[13px] font-medium text-white transition hover:bg-[#2c2c2a] disabled:opacity-50"
            >
              {abLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Generate Blind Match
            </button>

            {abStats && totalVotes > 0 && (
              <div className="flex items-center gap-3 text-[12px] text-[#6b6b68]">
                <span>
                  <strong className="text-[#141413]">{config.latest_tts_label}</strong>:{" "}
                  {abStats.latest_wins} ({latestPct}%)
                </span>
                <span>·</span>
                <span>
                  {config.flash_tts_label}: {abStats.flash_wins}
                </span>
                <span>·</span>
                <span>Tie: {abStats.ties}</span>
              </div>
            )}
          </div>

          {abMatch && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {(["A", "B"] as const).map((side) => {
                const slot = side === "A" ? abMatch.voice_a : abMatch.voice_b;
                const rev = abReveal?.reveal[side];
                const isWinner = abReveal?.vote.choice === side;

                return (
                  <div
                    key={side}
                    className={`rounded-[18px] border bg-white p-5 transition ${
                      isWinner ? "border-[#4b603c] ring-1 ring-[#dce4d3]" : "border-[#e8e8e6]"
                    }`}
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <span className="text-[14px] font-medium text-[#141413]">
                        {abReveal ? rev?.model_label : slot.label}
                      </span>
                      {abReveal && rev && (
                        <span className="font-mono text-[11px] text-[#6b6b68]">
                          {rev.elapsed_sec}s · ₹{rev.estimated_inr.toFixed(3)}
                        </span>
                      )}
                    </div>

                    <AudioPlayer src={slot.audio_url} />

                    {!abReveal ? (
                      <button
                        type="button"
                        onClick={() => castVote(side)}
                        className="mt-3.5 w-full rounded-full border border-[#e6e6e4] bg-[#fafaf9] py-2 text-[12.5px] font-medium text-[#141413] transition hover:border-[#141413] hover:bg-[#141413] hover:text-white"
                      >
                        Prefer Voice {side}
                      </button>
                    ) : (
                      <div className="mt-3 flex items-center justify-between text-[11.5px] text-[#6b6b68]">
                        <span>
                          {isWinner ? "Your pick" : "Alternative take"}
                        </span>
                        {rev?.request_id && (
                          <span className="font-mono text-[10px] text-[#9c9c98]">
                            {rev.request_id.slice(0, 14)}…
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {!abReveal && (
                <div className="md:col-span-2 flex justify-center">
                  <button
                    type="button"
                    onClick={() => castVote("tie")}
                    className="rounded-full px-4 py-1.5 text-[12px] text-[#6b6b68] hover:bg-[#f4f4f3] hover:text-[#141413]"
                  >
                    Call it a tie & reveal
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: FADE CHECK & PERSONA CLASH */}
      {tab === "stress" && (
        <div className="space-y-6">
          {/* Emotion Fade Test */}
          <div className="rounded-[18px] border border-[#e8e8e6] bg-white p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-[14.5px] font-medium text-[#141413]">
                  Emotion-Fade Check
                </h3>
                <p className="text-[12px] text-[#6b6b68]">
                  Compares sending 1 combined block vs split 1–2 sentence calls (repeating the tag in one request does not stop fade).
                </p>
              </div>
              <button
                type="button"
                onClick={runFadeCheck}
                disabled={fadeLoading}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#141413] px-4 py-1.5 text-[12px] font-medium text-white transition hover:bg-[#2c2c2a] disabled:opacity-50"
              >
                {fadeLoading && <Loader2 className="h-3 w-3 animate-spin" />}
                Run Fade Test
              </button>
            </div>

            {fadeResult && (
              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-xl bg-[#fafaf9] p-3.5">
                  <div className="mb-2 flex justify-between text-[12px]">
                    <span className="font-medium text-[#141413]">1-Shot Combined Call</span>
                    <span className="font-mono text-[#8a8a86]">{fadeResult.combined_chars} chars</span>
                  </div>
                  {fadeResult.one_shot.audio_url && (
                    <AudioPlayer src={fadeResult.one_shot.audio_url} compact />
                  )}
                </div>
                <div className="rounded-xl bg-[#eef2e9]/60 p-3.5">
                  <div className="mb-2 flex justify-between text-[12px]">
                    <span className="font-medium text-[#425833]">
                      Split Beats ({fadeResult.split_count} calls stitched)
                    </span>
                    <span className="font-mono text-[#4b603c]">
                      {fadeResult.split_stitched?.duration_sec}s
                    </span>
                  </div>
                  {fadeResult.split_stitched?.audio_url && (
                    <AudioPlayer src={fadeResult.split_stitched.audio_url} compact />
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Persona Clash */}
          <div className="rounded-[18px] border border-[#e8e8e6] bg-white p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-[14.5px] font-medium text-[#141413]">
                  Persona-Clash Trio
                </h3>
                <p className="text-[12px] text-[#6b6b68]">
                  Performs the exact same line across 3 contrasting archetypes in parallel.
                </p>
              </div>
              <button
                type="button"
                onClick={runPersonaClash}
                disabled={clashLoading || !text.trim()}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#141413] px-4 py-1.5 text-[12px] font-medium text-white transition hover:bg-[#2c2c2a] disabled:opacity-50"
              >
                {clashLoading && <Loader2 className="h-3 w-3 animate-spin" />}
                Run Clash
              </button>
            </div>

            {clashItems.length > 0 && (
              <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
                {clashItems.map((item) => (
                  <div key={item.speaker} className="rounded-xl border border-[#ececea] p-3">
                    <div className="mb-1 text-[13px] font-medium text-[#141413]">
                      {item.name}
                    </div>
                    <div className="mb-2.5 text-[11px] text-[#6b6b68]">{item.category}</div>
                    {item.audio_url ? (
                      <AudioPlayer src={item.audio_url} compact />
                    ) : (
                      <div className="text-[11px] text-[#9e3326]">{item.error}</div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: SAARAS ROUND-TRIP AUDIT */}
      {tab === "audit" && (
        <div className="rounded-[18px] border border-[#e8e8e6] bg-white p-5">
          <h3 className="text-[14.5px] font-medium text-[#141413]">
            Saaras STT Round-Trip Pronunciation Audit
          </h3>
          <p className="mt-1 text-[12px] text-[#6b6b68]">
            Transcribes generated audio back to text and flags dropped words, mispronounced numbers/names, or tags spoken aloud.
          </p>

          {renderedClips.length === 0 ? (
            <div className="mt-5 rounded-xl bg-[#f7f7f6] px-4 py-5 text-center text-[13px] text-[#6b6b68]">
              Generate at least one beat in <strong>Studio</strong> to audit it here.
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              <div className="flex flex-wrap gap-2">
                <select
                  value={selectedClipKey}
                  onChange={(e) => setSelectedClipKey(e.target.value)}
                  className="min-w-[260px] flex-1 cursor-pointer rounded-full border border-[#e6e6e4] bg-[#fafaf9] px-4 py-2 text-[12.5px] text-[#141413] outline-none"
                >
                  {renderedClips.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={runAudit}
                  disabled={auditLoading}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#141413] px-5 py-2 text-[12.5px] font-medium text-white transition hover:bg-[#2c2c2a] disabled:opacity-50"
                >
                  {auditLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Run Audit
                </button>
              </div>

              {auditRes && auditRes.ok && (
                <div className="space-y-3 rounded-xl bg-[#fafaf9] p-4">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[#141413]">
                      <CheckCircle2 className="h-4 w-4 text-[#4b603c]" />
                      Word match: {auditRes.match_pct}%
                    </span>
                    <span className="font-mono text-[11px] text-[#8a8a86]">
                      {auditRes.elapsed_sec}s · {auditRes.detected_language || "auto"}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div className="rounded-lg border border-[#ececea] bg-white p-3">
                      <div className="mb-1 text-[10.5px] font-medium uppercase tracking-wider text-[#9c9c98]">
                        Intended (tags stripped)
                      </div>
                      <p className="text-[13px] text-[#141413]">{auditRes.intended}</p>
                    </div>
                    <div className="rounded-lg border border-[#ececea] bg-white p-3">
                      <div className="mb-1 text-[10.5px] font-medium uppercase tracking-wider text-[#9c9c98]">
                        Saaras Transcribed
                      </div>
                      <p className="text-[13px] text-[#141413]">{auditRes.transcribed}</p>
                    </div>
                  </div>

                  {auditRes.leaked_tags && auditRes.leaked_tags.length > 0 && (
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-[#fdf1ef] px-3 py-1 text-[11.5px] font-medium text-[#b43c2c]">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Possible leaked tag words spoken aloud: {auditRes.leaked_tags.join(", ")}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
