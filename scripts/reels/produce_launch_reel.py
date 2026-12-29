#!/usr/bin/env python3
"""
Syria3D (@Syria3d.sy) One-Command Complete Reel Producer (Video + Cover + Caption + ElevenLabs Script + QA Sheet).

Usage:
  # Produce Launch Reel #1 without voiceover (preview + ambient bed + SFX):
  python3 scripts/reels/produce_launch_reel.py --id=launch-01-battle

  # Produce Launch Reel #1 with your ElevenLabs Arabic voiceover MP3:
  python3 scripts/reels/produce_launch_reel.py --id=launch-01-battle --voiceover=/path/to/voice.mp3

  # List available launch pack templates:
  python3 scripts/reels/produce_launch_reel.py --list
"""

import argparse
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PACK_PATH = ROOT / "launch_pack.json"


def run_step(cmd: list[str]) -> None:
    print("->", " ".join(str(c) for c in cmd))
    subprocess.run(cmd, check=True)


def main() -> int:
    pack = json.loads(PACK_PATH.read_text(encoding="utf-8"))
    reels_by_id = {r["id"]: r for r in pack["reels"]}

    parser = argparse.ArgumentParser(description="Syria3D One-Command Reel Producer")
    parser.add_argument("--list", action="store_true", help="List available launch pack Reel IDs")
    parser.add_argument("--id", default="launch-01-battle", help="Reel ID from launch_pack.json")
    parser.add_argument("--url", default="https://syria3d-map.cloud.run", help="Syria3D live or local URL")
    parser.add_argument("--voiceover", type=Path, default=None, help="Path to ElevenLabs MP3/WAV voiceover")
    parser.add_argument("--tempo", type=float, default=1.0, help="Voiceover tempo (default 1.0)")
    parser.add_argument("--fps", type=int, default=30, help="Frames per second (default 30)")
    parser.add_argument("--preset-enc", default="medium", choices=["ultrafast", "fast", "medium", "slow"])
    parser.add_argument("--out-root", type=Path, default=Path("reels-output"))
    parser.add_argument("--stills-only", action="store_true")
    args = parser.parse_args()

    if args.list:
        for r in pack["reels"]:
            print(f"  {r['id']:22s} | {r['preset']:17s} | {r['title']}")
        return 0

    if args.id not in reels_by_id:
        print(f"ERROR: Unknown reel id '{args.id}'. Use --list to see valid IDs.", file=sys.stderr)
        return 2

    spec = reels_by_id[args.id]
    out_dir = (args.out_root / spec["id"]).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    # 1. Write ElevenLabs voiceover script + timeline.json
    script_path = out_dir / "elevenlabs_script.txt"
    script_path.write_text(spec["elevenlabs_script"].strip() + "\n", encoding="utf-8")
    timeline_path = out_dir / "timeline.json"
    timeline_path.write_text(json.dumps(spec["timeline"], ensure_ascii=False, indent=2), encoding="utf-8")

    # 2. Generate & lint 6-block Syrian caption
    caption_path = out_dir / "caption.txt"
    cap_cmd = [
        sys.executable,
        str(ROOT / "caption_lint.py"),
        "--hook",
        spec["caption_hook"],
        "--proof",
        spec["caption_proof"],
        "--question",
        spec["caption_question"],
        "--hashtags",
        ",".join(spec["caption_hashtags"]),
        "--out",
        str(caption_path),
    ]
    if spec.get("expected_count"):
        cap_cmd += ["--expected-count", str(spec["expected_count"])]
    run_step(cap_cmd)

    # 3. Generate verified 1080x1920 3:4 safe-zone cover (clean ?nocap=1 3D capture)
    cover_path = out_dir / "cover.jpg"
    cover_cmd = [
        sys.executable,
        str(ROOT / "generate_cover.py"),
        "--url",
        args.url,
        "--preset",
        spec["preset"],
        "--gov",
        spec.get("gov", ""),
        "--hood",
        spec.get("hood", ""),
        "--time",
        spec.get("time", "day"),
        "--dur",
        str(spec.get("duration", 18)),
        "--t",
        str(spec.get("cover_t", round(spec.get("duration", 18) * 0.4, 2))),
        "--title",
        spec["cover_title"],
        "--subline",
        spec.get("cover_subline", ""),
        "--out",
        str(cover_path),
    ]
    run_step(cover_cmd)

    # 4. Render deterministic frame-by-frame Reel + audio mastering + Contact Sheet QA
    render_cmd = [
        sys.executable,
        str(ROOT / "render_reel.py"),
        "--url",
        args.url,
        "--preset",
        spec["preset"],
        "--gov",
        spec.get("gov", ""),
        "--hood",
        spec.get("hood", ""),
        "--time",
        spec.get("time", "day"),
        "--duration",
        str(spec.get("duration", 18)),
        "--fps",
        str(args.fps),
        "--preset-enc",
        args.preset_enc,
        "--timeline",
        str(timeline_path),
        "--out-dir",
        str(out_dir),
    ]
    if spec.get("breaking"):
        render_cmd.append("--breaking")
    if args.voiceover:
        render_cmd += ["--voiceover", str(args.voiceover), "--tempo", str(args.tempo)]
    if args.stills_only:
        render_cmd.append("--stills-only")
    run_step(render_cmd)

    print("\n=== SYRIA3D REEL PACK READY ===")
    print(f"  Folder:            {out_dir}")
    print(f"  Video (9:16 MP4):  {out_dir / 'reel.mp4'}")
    print(f"  Cover (3:4 safe):  {cover_path}")
    print(f"  Caption (linted):  {caption_path}")
    print(f"  QA Contact Sheet:  {out_dir / 'contact_sheet.jpg'}")
    print(f"  ElevenLabs Script: {script_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
