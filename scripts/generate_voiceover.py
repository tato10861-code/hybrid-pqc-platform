#!/usr/bin/env python3
"""
Generates a professional English voiceover for public/video/platform-overview.mp4,
synchronized to public/video/captions.en.vtt, and muxes it into the video.

Usage:
  python3 scripts/generate_voiceover.py [--voice en-US-AndrewMultilingualNeural]

Requires: edge-tts, imageio-ffmpeg (pip). Writes:
  public/video/voiceover.en.m4a          — full narration track
  public/video/platform-overview.voiced.mp4 — video with the narration embedded
"""

import argparse
import asyncio
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import edge_tts
from imageio_ffmpeg import get_ffmpeg_exe

FFMPEG = get_ffmpeg_exe()
VIDEO = Path("public/video/platform-overview.mp4")
CAPTIONS = Path("public/video/captions.en.vtt")
VOICE_TRACK = Path("public/video/voiceover.en.m4a")
VOICED = Path("public/video/platform-overview.voiced.mp4")

CUE_RE = re.compile(
    r"(\d{2}):(\d{2}):(\d{2})\.(\d{3}) --> (\d{2}):(\d{2}):(\d{2})\.(\d{3})\n(.*?)(?:\n\n|\n*$)",
    re.S,
)


def ts_to_sec(h: str, m: str, s: str, ms: str) -> float:
    return int(h) * 3600 + int(m) * 60 + int(s) + int(ms) / 1000.0


def parse_cues(vtt: str):
    cues = []
    for m in CUE_RE.finditer(vtt):
        start = ts_to_sec(*m.groups()[0:4])
        end = ts_to_sec(*m.groups()[4:8])
        text = " ".join(m.group(9).split())
        if text:
            cues.append((start, end, text))
    return cues


def probe_duration(path: Path) -> float:
    out = subprocess.run(
        [FFMPEG, "-i", str(path)], capture_output=True, text=True
    ).stderr
    m = re.search(r"Duration: (\d+):(\d+):(\d+)\.(\d+)", out)
    if not m:
        raise RuntimeError(f"cannot probe duration of {path}")
    h, mi, s, cs = m.groups()
    return int(h) * 3600 + int(mi) * 60 + int(s) + int(cs) / 100.0


async def synth(text: str, voice: str, out: Path, attempts: int = 4) -> None:
    for attempt in range(attempts):
        try:
            await edge_tts.Communicate(text, voice, rate="-4%").save(str(out))
            return
        except Exception as exc:  # transient service/rate-limit failures
            if attempt == attempts - 1:
                raise
            wait = 2.0 * (attempt + 1)
            print(f"  retry {attempt + 1} after {wait:.0f}s ({exc.__class__.__name__})")
            await asyncio.sleep(wait)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--voice", default="en-US-AndrewMultilingualNeural")
    args = ap.parse_args()

    cues = parse_cues(CAPTIONS.read_text(encoding="utf-8"))
    if not cues:
        print("no cues parsed from", CAPTIONS)
        return 1

    video_duration = probe_duration(VIDEO)
    print(f"{len(cues)} cues · video {video_duration:.2f}s · voice {args.voice}")

    import asyncio

    with tempfile.TemporaryDirectory() as td:
        tmp = Path(td)
        padded: list[Path] = []

        async def synth_all():
            for idx, (start, end, text) in enumerate(cues):
                raw = tmp / f"seg{idx:03d}.mp3"
                await synth(text, args.voice, raw)
                await asyncio.sleep(1.5)

        asyncio.run(synth_all())

        for idx, (start, end, _text) in enumerate(cues):
            raw = tmp / f"seg{idx:03d}.mp3"
            slot = end - start
            seg_dur = probe_duration(raw)
            seg_out = tmp / f"pad{idx:03d}.wav"

            # Fit the narration inside its cue slot: speed up slightly when the
            # segment overruns, otherwise pad with silence to fill the slot.
            pad_filter = "apad" if seg_dur <= slot else "atempo={:.3f}".format(
                min(1.35, seg_dur / slot)
            )
            subprocess.run(
                [
                    FFMPEG, "-y", "-loglevel", "error", "-i", str(raw),
                    "-af", pad_filter, "-t", f"{slot:.3f}",
                    "-ar", "48000", "-ac", "2", str(seg_out),
                ],
                check=True,
            )
            padded.append(seg_out)

        # Silence before the first cue and after the last cue, sized to the video.
        first_gap = max(0.0, cues[0][0])
        last_end = cues[-1][1]
        tail = max(0.0, video_duration - last_end)
        if first_gap > 0:
            subprocess.run(
                [FFMPEG, "-y", "-loglevel", "error", "-f", "lavfi",
                 "-i", "anullsrc=channel_layout=stereo:sample_rate=48000",
                 "-t", f"{first_gap:.3f}", str(tmp / "lead.wav")],
                check=True,
            )
            padded.insert(0, tmp / "lead.wav")
        if tail > 0:
            subprocess.run(
                [FFMPEG, "-y", "-loglevel", "error", "-f", "lavfi",
                 "-i", "anullsrc=channel_layout=stereo:sample_rate=48000",
                 "-t", f"{tail:.3f}", str(tmp / "tail.wav")],
                check=True,
            )
            padded.append(tmp / "tail.wav")

        concat_list = tmp / "list.txt"
        concat_list.write_text(
            "".join(f"file '{p.as_posix()}'\n" for p in padded), encoding="utf-8"
        )
        voiceover_wav = tmp / "voiceover.wav"
        subprocess.run(
            [FFMPEG, "-y", "-loglevel", "error", "-f", "concat", "-safe", "0",
             "-i", str(concat_list), "-c", "copy", str(voiceover_wav)],
            check=True,
        )

        total = probe_duration(voiceover_wav)
        print(f"voiceover assembled: {total:.2f}s (video {video_duration:.2f}s)")
        if abs(total - video_duration) > 1.0:
            subprocess.run(
                [FFMPEG, "-y", "-loglevel", "error", "-i", str(voiceover_wav),
                 "-af", f"apad", "-t", f"{video_duration:.3f}",
                 "-ar", "48000", "-ac", "2", str(tmp / "voiceover_fit.wav")],
                check=True,
            )
            voiceover_wav = tmp / "voiceover_fit.wav"

        subprocess.run(
            [FFMPEG, "-y", "-loglevel", "error", "-i", str(voiceover_wav),
             "-c:a", "aac", "-b:a", "128k", str(VOICE_TRACK)],
            check=True,
        )

    subprocess.run(
        [FFMPEG, "-y", "-loglevel", "error", "-i", str(VIDEO),
         "-i", str(VOICE_TRACK), "-map", "0:v:0", "-map", "1:a:0",
         "-c:v", "copy", "-c:a", "copy", "-shortest", str(VOICED)],
        check=True,
    )
    print(f"wrote {VOICED} ({VOICED.stat().st_size / 1e6:.1f} MB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
