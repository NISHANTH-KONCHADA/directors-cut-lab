import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";

interface AudioPlayerProps {
  src: string;
  compact?: boolean;
  label?: string;
}

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function AudioPlayer({ src, compact = false, label }: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    setPlaying(false);
    setCurrent(0);
    setDuration(0);
  }, [src]);

  const toggle = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  const seek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const el = audioRef.current;
    if (!el) return;
    const val = Number(e.target.value);
    el.currentTime = val;
    setCurrent(val);
  };

  const pct = duration > 0 ? Math.min(100, (current / duration) * 100) : 0;

  return (
    <div
      className={`flex items-center gap-3 ${
        compact
          ? "rounded-xl bg-[#f7f7f6] px-2.5 py-2"
          : "rounded-2xl border border-[#e8e8e6] bg-[#fafaf9] px-3.5 py-2.5"
      }`}
    >
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setCurrent(0);
        }}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime || 0)}
      />

      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? "Pause audio" : "Play audio"}
        className={`flex shrink-0 items-center justify-center rounded-full bg-[#141413] text-white transition hover:bg-[#2c2c2a] ${
          compact ? "h-7 w-7" : "h-9 w-9"
        }`}
      >
        {playing ? (
          <Pause className={compact ? "h-3 w-3" : "h-3.5 w-3.5"} strokeWidth={2} />
        ) : (
          <Play
            className={`${compact ? "h-3 w-3" : "h-3.5 w-3.5"} translate-x-[0.5px]`}
            strokeWidth={2}
          />
        )}
      </button>

      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {label && (
          <span className="truncate text-[11px] font-medium text-[#6b6b68]">{label}</span>
        )}
        <div className="relative flex items-center">
          <div className="h-[3px] w-full overflow-hidden rounded-full bg-[#e2e2df]">
            <div
              className="h-full rounded-full bg-[#141413] transition-[width] duration-75"
              style={{ width: `${pct}%` }}
            />
          </div>
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.05}
            value={current}
            onChange={seek}
            aria-label="Seek audio"
            className="absolute inset-0 h-4 w-full cursor-pointer opacity-0"
          />
        </div>
      </div>

      <span className="shrink-0 font-mono text-[11px] tabular-nums text-[#6b6b68]">
        {fmtTime(current)} / {fmtTime(duration)}
      </span>
    </div>
  );
}
