"""Lossless WAV stitching using Python stdlib wave (no ffmpeg required)."""

from __future__ import annotations

import io
import wave
from pathlib import Path


def wav_duration_seconds(data: bytes) -> float:
    with wave.open(io.BytesIO(data), "rb") as wf:
        frames = wf.getnframes()
        rate = wf.getframerate() or 1
        return round(frames / float(rate), 2)


def stitch_wav_clips(
    clips: list[tuple[Path, int]],
    output_path: Path,
) -> float:
    """Stitch (wav_path, pause_after_ms) tuples into a single WAV file.

    Assumes matching sample rate/channels/sampwidth (we request 22050 Hz WAV uniformly).
    Returns total duration in seconds.
    """
    if not clips:
        raise ValueError("No audio clips provided to stitch.")

    params = None
    total_frames = 0
    output_path.parent.mkdir(parents=True, exist_ok=True)

    with wave.open(str(output_path), "wb") as out_wf:
        for idx, (clip_path, pause_ms) in enumerate(clips):
            with wave.open(str(clip_path), "rb") as in_wf:
                cur_params = in_wf.getparams()
                if params is None:
                    params = cur_params
                    out_wf.setnchannels(cur_params.nchannels)
                    out_wf.setsampwidth(cur_params.sampwidth)
                    out_wf.setframerate(cur_params.framerate)
                elif (
                    cur_params.nchannels != params.nchannels
                    or cur_params.sampwidth != params.sampwidth
                    or cur_params.framerate != params.framerate
                ):
                    raise ValueError(
                        "Audio format mismatch across beats; re-render beats with matching sample rate."
                    )
                frames = in_wf.readframes(in_wf.getnframes())
                out_wf.writeframes(frames)
                total_frames += in_wf.getnframes()

            if idx < len(clips) - 1 and pause_ms > 0:
                silence_frames = int(params.framerate * (pause_ms / 1000.0))
                silence_bytes = b"\x00" * (silence_frames * params.nchannels * params.sampwidth)
                out_wf.writeframes(silence_bytes)
                total_frames += silence_frames

    rate = params.framerate if params else 22050
    return round(total_frames / float(rate), 2)
