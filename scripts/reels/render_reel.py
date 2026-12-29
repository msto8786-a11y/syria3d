#!/usr/bin/env python3
"""
Syria3D (@Syria3d.sy) Deterministic Frame-by-Frame 9:16 Reels Renderer & ElevenLabs Audio Mastering Pipeline.

Features (per syria3d-code-reels skill):
  - Pure deterministic window.seek(f / fps) frame capture at 1080x1920 (no stutter, no live RAF drift)
  - Crash-resumable JPEG frames (quality=94) + atomic lockfile (/tmp/syria3d_reel_render.lock)
  - Pre-flight 3-still check (0s, 4s, 9s) + automatic Frame 0 brightness assertion (avg luma >= 70)
  - ElevenLabs voiceover support (--voiceover=voice.mp3):
      * Probes exact duration via ffprobe and scales timeline cleanly
      * Broadcast vocal mastering (highpass=70Hz, optional tempo, loudnorm I=-15 TP=-1.5 LRA=9)
      * Warm synthesized ambient bed (110/164.81/220Hz lowpassed) ducked cleanly under voice + 1.2s fade-out
      * Sparse synthesized tick SFX on counter beats + whoosh SFX on camera transitions
  - Instagram-ready H.264 MP4 mastering (libx264 -preset slow -crf 17 -pix_fmt yuv420p -colorspace bt709 +faststart)
  - Automatic 3x3 (9-frame) QA Contact Sheet (contact_sheet.jpg)
"""

import argparse
import fcntl
import json
import math
import subprocess
import sys
import urllib.parse
from pathlib import Path

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

LOCK_FILE = Path("/tmp/syria3d_reel_render.lock")


def run_cmd(cmd: list[str], quiet: bool = False) -> subprocess.CompletedProcess:
    return subprocess.run(
        cmd,
        check=True,
        stdout=subprocess.PIPE if quiet else None,
        stderr=subprocess.PIPE if quiet else None,
        text=True,
    )


def probe_audio_duration(audio_path: Path) -> float:
    res = run_cmd(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(audio_path),
        ],
        quiet=True,
    )
    return float(res.stdout.strip())


def compute_avg_luma(img_path: Path) -> float:
    with Image.open(img_path) as im:
        gray = im.convert("L")
        hist = gray.histogram()
        total_px = sum(hist)
        if total_px <= 0:
            return 0.0
        weighted = sum(i * c for i, c in enumerate(hist))
        return weighted / total_px


def scale_timeline_to_duration(timeline: dict, target_dur: float) -> dict:
    old_dur = float(timeline.get("duration") or target_dur)
    if old_dur <= 0 or abs(old_dur - target_dur) < 0.05:
        out = dict(timeline)
        out["duration"] = round(target_dur, 3)
        return out
    ratio = target_dur / old_dur
    scaled_beats = []
    for b in timeline.get("beats", []):
        nb = dict(b)
        nb["start"] = round(float(b["start"]) * ratio, 3)
        nb["end"] = round(float(b["end"]) * ratio, 3)
        scaled_beats.append(nb)
    out = dict(timeline)
    out["duration"] = round(target_dur, 3)
    if "endCardStart" in timeline and timeline["endCardStart"] is not None:
        out["endCardStart"] = round(float(timeline["endCardStart"]) * ratio, 3)
    out["beats"] = scaled_beats
    return out


def build_contact_sheet(frames_dir: Path, total_frames: int, fps: int, out_sheet: Path) -> None:
    indices = [
        min(total_frames - 1, max(0, round(i * (total_frames - 1) / 8)))
        for i in range(9)
    ]
    tile_w, tile_h = 360, 640
    sheet = Image.new("RGB", (tile_w * 3, tile_h * 3), (12, 16, 24))
    draw = ImageDraw.Draw(sheet)

    for idx_pos, frame_idx in enumerate(indices):
        fp = frames_dir / f"{frame_idx:05d}.jpg"
        if not fp.exists():
            continue
        with Image.open(fp) as im:
            thumb = im.resize((tile_w, tile_h), Image.Resampling.LANCZOS)
        col = idx_pos % 3
        row = idx_pos // 3
        x0, y0 = col * tile_w, row * tile_h
        sheet.paste(thumb, (x0, y0))
        sec = frame_idx / fps
        luma = compute_avg_luma(fp)
        label = f"t={sec:.1f}s | L={luma:.0f}"
        draw.rectangle([x0 + 8, y0 + 8, x0 + 188, y0 + 36], fill=(15, 18, 26))
        draw.text((x0 + 16, y0 + 14), label, fill=(255, 211, 107))

    out_sheet.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_sheet, format="JPEG", quality=92)


def build_master_audio(
    out_wav: Path,
    duration: float,
    voiceover: Path | None,
    tempo: float,
    timeline: dict | None,
) -> Path:
    """
    Synthesizes ambient pad + sparse tick/whoosh SFX and masters ElevenLabs voiceover (if provided).
    Always outputs a stereo 48kHz WAV ready for AAC 128k muxing.
    """
    tmp_dir = out_wav.parent / ".audio_tmp"
    tmp_dir.mkdir(parents=True, exist_ok=True)

    # 1. Warm ambient musical pad (110 / 164.81 / 220 Hz sine chord, gentle tremolo, 900Hz lowpass)
    pad_wav = tmp_dir / "pad.wav"
    fade_start = max(0.0, duration - 1.2)
    pad_vol = 0.16 if voiceover else 0.30
    pad_filter = (
        f"aevalsrc=0.33*sin(2*PI*110*t)+0.28*sin(2*PI*164.81*t)+0.24*sin(2*PI*220*t)"
        f":s=48000:d={duration:.3f},"
        f"tremolo=f=0.18:d=0.35,"
        f"lowpass=f=880,"
        f"afade=t=in:st=0:d=0.35,"
        f"afade=t=out:st={fade_start:.3f}:d=1.2,"
        f"volume={pad_vol},aformat=channel_layouts=stereo"
    )
    run_cmd(["ffmpeg", "-y", "-f", "lavfi", "-i", pad_filter, "-t", f"{duration:.3f}", str(pad_wav)], quiet=True)

    # 2. Synthesized tick SFX (1400Hz 0.055s crisp click) & whoosh SFX (filtered pink noise 0.45s)
    tick_wav = tmp_dir / "tick.wav"
    whoosh_wav = tmp_dir / "whoosh.wav"
    run_cmd(
        [
            "ffmpeg", "-y", "-f", "lavfi",
            "-i", "sine=frequency=1400:sample_rate=48000:duration=0.055,afade=t=out:st=0.01:d=0.045,volume=0.28,aformat=channel_layouts=stereo",
            str(tick_wav),
        ],
        quiet=True,
    )
    run_cmd(
        [
            "ffmpeg", "-y", "-f", "lavfi",
            "-i", "anoisesrc=color=pink:sample_rate=48000:duration=0.45,bandpass=f=850:w=500,afade=t=in:st=0:d=0.12,afade=t=out:st=0.18:d=0.27,volume=0.32,aformat=channel_layouts=stereo",
            str(whoosh_wav),
        ],
        quiet=True,
    )

    # Compute SFX timestamps from timeline beats (whoosh on beat cuts, sparse ticks on counter beats)
    whoosh_ms: list[int] = []
    tick_ms: list[int] = []
    if timeline and timeline.get("beats"):
        for idx, b in enumerate(timeline["beats"]):
            st = float(b.get("start", 0))
            en = float(b.get("end", st + 2.0))
            if idx > 0 and st < duration - 0.5:
                whoosh_ms.append(int(st * 1000))
            if b.get("counterTo") is not None:
                span = min(1.8, (en - st) * 0.7)
                for step in range(5):
                    tm = st + step * (span / 5.0)
                    if tm < duration - 0.3:
                        tick_ms.append(int(tm * 1000))
    else:
        for frac in (0.24, 0.56, 0.80):
            whoosh_ms.append(int(duration * frac * 1000))

    inputs = ["-i", str(pad_wav)]
    mix_labels = ["[0:a]"]
    filter_parts: list[str] = []
    next_idx = 1

    # Optional ElevenLabs voiceover mastering
    if voiceover:
        vo_wav = tmp_dir / "voiceover_master.wav"
        tempo_filter = f"atempo={tempo:.3f}," if abs(tempo - 1.0) > 0.005 else ""
        vo_chain = (
            f"aresample=48000,{tempo_filter}highpass=f=70,"
            f"loudnorm=I=-15:TP=-1.5:LRA=9,"
            f"adelay=300|300,aformat=channel_layouts=stereo"
        )
        run_cmd(
            ["ffmpeg", "-y", "-i", str(voiceover), "-af", vo_chain, "-t", f"{duration:.3f}", str(vo_wav)],
            quiet=True,
        )
        inputs += ["-i", str(vo_wav)]
        mix_labels.append(f"[{next_idx}:a]")
        next_idx += 1

    # Add delayed whooshes (cap 6)
    for ms in whoosh_ms[:6]:
        inputs += ["-i", str(whoosh_wav)]
        lbl = f"w{next_idx}"
        filter_parts.append(f"[{next_idx}:a]adelay={ms}|{ms}[{lbl}]")
        mix_labels.append(f"[{lbl}]")
        next_idx += 1

    # Add delayed ticks (cap 8)
    for ms in tick_ms[:8]:
        inputs += ["-i", str(tick_wav)]
        lbl = f"t{next_idx}"
        filter_parts.append(f"[{next_idx}:a]adelay={ms}|{ms}[{lbl}]")
        mix_labels.append(f"[{lbl}]")
        next_idx += 1

    amix_in = "".join(mix_labels)
    filter_parts.append(
        f"{amix_in}amix=inputs={len(mix_labels)}:duration=first:dropout_transition=0:normalize=0,"
        f"alimiter=limit=0.92[aout]"
    )
    filter_complex = ";".join(filter_parts)

    run_cmd(
        [
            "ffmpeg",
            "-y",
            *inputs,
            "-filter_complex",
            filter_complex,
            "-map",
            "[aout]",
            "-t",
            f"{duration:.3f}",
            "-ar",
            "48000",
            "-ac",
            "2",
            str(out_wav),
        ],
        quiet=True,
    )
    return out_wav


def main() -> int:
    parser = argparse.ArgumentParser(description="Syria3D (@Syria3d.sy) Deterministic 9:16 Reels Renderer")
    parser.add_argument("--url", default="https://syria3d-map.cloud.run", help="Syria3D URL (live or local)")
    parser.add_argument("--preset", default="battle-arena", choices=["battle-arena", "growth-story", "house-spotlight", "neighborhood-tour"])
    parser.add_argument("--gov", default="")
    parser.add_argument("--hood", default="")
    parser.add_argument("--handle", default="")
    parser.add_argument("--time", default="day", choices=["day", "sunset", "night"])
    parser.add_argument("--breaking", action="store_true", help="Enable breaking-news red card on Beat 1")
    parser.add_argument("--count", type=int, default=None, help="Explicit counter override matching caption/voiceover")
    parser.add_argument("--duration", type=float, default=20.0, help="Duration in seconds (auto-adjusted if --voiceover is passed)")
    parser.add_argument("--fps", type=int, default=30)
    parser.add_argument("--voiceover", type=Path, default=None, help="Optional ElevenLabs MP3/WAV voiceover track")
    parser.add_argument("--tempo", type=float, default=1.0, help="Voiceover tempo multiplier (e.g. 1.0 or 1.10)")
    parser.add_argument("--timeline", type=Path, default=None, help="Optional JSON ReelTimelineSpec file")
    parser.add_argument("--out-dir", type=Path, required=True, help="Output folder for reel.mp4, frames, and contact_sheet.jpg")
    parser.add_argument("--stills-only", action="store_true", help="Render only 0s, 4s, 9s pre-flight QA stills")
    parser.add_argument("--min-luma", type=float, default=70.0, help="Minimum Frame 0 brightness assertion (default 70)")
    parser.add_argument("--crf", type=int, default=17, help="H.264 CRF quality (default 17)")
    parser.add_argument("--preset-enc", default="medium", choices=["ultrafast", "fast", "medium", "slow"], help="x264 encode preset")
    args = parser.parse_args()

    out_dir = args.out_dir.resolve()
    frames_dir = out_dir / "frames"
    stills_dir = out_dir / "stills"
    frames_dir.mkdir(parents=True, exist_ok=True)
    stills_dir.mkdir(parents=True, exist_ok=True)

    timeline_obj: dict | None = None
    if args.timeline:
        timeline_obj = json.loads(args.timeline.read_text(encoding="utf-8"))

    duration = float(args.duration)
    if args.voiceover:
        if not args.voiceover.exists():
            print(f"ERROR: Voiceover file not found: {args.voiceover}", file=sys.stderr)
            return 2
        vo_raw_dur = probe_audio_duration(args.voiceover)
        vo_eff_dur = vo_raw_dur / max(0.5, args.tempo)
        # 0.3s lead + voiceover + 0.6s tail + 2.8s branded end card
        duration = round(max(8.0, vo_eff_dur + 3.7), 2)
        print(f"ElevenLabs voiceover detected ({vo_raw_dur:.2f}s @ tempo {args.tempo} -> Reel duration {duration:.2f}s)")
    elif timeline_obj and timeline_obj.get("duration"):
        duration = float(timeline_obj["duration"])

    if timeline_obj:
        timeline_obj = scale_timeline_to_duration(timeline_obj, duration)
        (out_dir / "timeline_used.json").write_text(
            json.dumps(timeline_obj, ensure_ascii=False, indent=2), encoding="utf-8"
        )

    parsed = urllib.parse.urlparse(args.url)
    qs = dict(urllib.parse.parse_qsl(parsed.query))
    qs["autoshoot"] = "1"
    qs["seekmode"] = "1"
    qs["preset"] = args.preset
    qs["time"] = args.time
    qs["dur"] = f"{duration:.3f}"
    if args.gov:
        qs["gov"] = args.gov
    if args.hood:
        qs["hood"] = args.hood
    if args.handle:
        qs["handle"] = args.handle.lstrip("@")
    if args.breaking:
        qs["breaking"] = "1"
    if args.count is not None:
        qs["count"] = str(args.count)
    target_url = urllib.parse.urlunparse(parsed._replace(query=urllib.parse.urlencode(qs)))

    total_frames = max(1, int(math.ceil(duration * args.fps)))
    print(f"Rendering Syria3D 9:16 Reel ({args.preset}, {duration:.2f}s, {total_frames} frames @ {args.fps}fps)")
    print(f"Scene URL: {target_url}")

    LOCK_FILE.parent.mkdir(parents=True, exist_ok=True)
    with open(LOCK_FILE, "w", encoding="utf-8") as lock_fh:
        try:
            fcntl.flock(lock_fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print("ERROR: Another Syria3D render is already holding /tmp/syria3d_reel_render.lock.", file=sys.stderr)
            return 3

        with sync_playwright() as p:
            browser = p.chromium.launch(
                headless=True,
                args=[
                    "--use-gl=angle",
                    "--use-angle=swiftshader",
                    "--enable-unsafe-swiftshader",
                    "--ignore-gpu-blocklist",
                    "--disable-accelerated-2d-canvas",
                ],
            )
            ctx = browser.new_context(viewport={"width": 1080, "height": 1920}, device_scale_factor=1)
            page = ctx.new_page()
            page.goto(target_url, wait_until="networkidle", timeout=60000)
            page.wait_for_function(
                "() => window.ready === true && typeof window.seek === 'function'",
                timeout=60000,
            )
            page.evaluate("() => document.fonts ? document.fonts.ready : Promise.resolve()")

            if timeline_obj:
                page.evaluate("(spec) => window.setReelTimeline && window.setReelTimeline(spec)", timeline_obj)

            # Pre-flight 3-still verification (0s, 4s, 9s)
            still_times = [0.0, min(4.0, duration * 0.25), min(9.0, duration * 0.55)]
            for st in still_times:
                sp = stills_dir / f"still_{st:.1f}s.jpg"
                page.evaluate(f"() => window.seek({st:.4f})")
                page.screenshot(path=str(sp), type="jpeg", quality=94)
            f0_luma = compute_avg_luma(stills_dir / f"still_{still_times[0]:.1f}s.jpg")
            print(f"Pre-flight Frame 0 average luma: {f0_luma:.1f} (threshold >= {args.min_luma:.1f})")
            if f0_luma < args.min_luma:
                print(
                    f"ERROR: Frame 0 is too dark (luma {f0_luma:.1f} < {args.min_luma:.1f}). Use bright day/sunset framing on Frame 0.",
                    file=sys.stderr,
                )
                ctx.close()
                browser.close()
                return 4

            if args.stills_only:
                print(f"PASS: Pre-flight stills saved in {stills_dir}")
                ctx.close()
                browser.close()
                return 0

            # Resumable frame-by-frame capture
            rendered_new = 0
            for f in range(total_frames):
                fp = frames_dir / f"{f:05d}.jpg"
                if fp.exists() and fp.stat().st_size > 2048:
                    continue
                t_sec = f / args.fps
                page.evaluate(f"() => window.seek({t_sec:.6f})")
                page.screenshot(path=str(fp), type="jpeg", quality=94)
                rendered_new += 1
                if rendered_new % 60 == 0 or f == total_frames - 1:
                    pct = int(((f + 1) / total_frames) * 100)
                    print(f"  Frame {f + 1}/{total_frames} ({pct}%)")

            ctx.close()
            browser.close()

    # Build 9-frame QA Contact Sheet
    contact_sheet = out_dir / "contact_sheet.jpg"
    build_contact_sheet(frames_dir, total_frames, args.fps, contact_sheet)
    print(f"QA Contact Sheet written: {contact_sheet}")

    # Master audio (ElevenLabs voiceover + ambient bed + tick/whoosh SFX)
    master_wav = out_dir / "master_audio.wav"
    build_master_audio(master_wav, duration, args.voiceover, args.tempo, timeline_obj)

    # Encode Instagram-ready H.264 MP4 (bt709, yuv420p, +faststart, AAC 128k)
    final_mp4 = out_dir / "reel.mp4"
    run_cmd(
        [
            "ffmpeg",
            "-y",
            "-framerate",
            str(args.fps),
            "-i",
            str(frames_dir / "%05d.jpg"),
            "-i",
            str(master_wav),
            "-c:v",
            "libx264",
            "-preset",
            args.preset_enc,
            "-crf",
            str(args.crf),
            "-pix_fmt",
            "yuv420p",
            "-color_range",
            "tv",
            "-colorspace",
            "bt709",
            "-color_primaries",
            "bt709",
            "-color_trc",
            "bt709",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-shortest",
            "-movflags",
            "+faststart",
            str(final_mp4),
        ],
        quiet=True,
    )
    size_mb = final_mp4.stat().st_size / (1024 * 1024)
    print(f"DONE: Broadcast 9:16 MP4 ready ({size_mb:.2f} MB): {final_mp4}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
