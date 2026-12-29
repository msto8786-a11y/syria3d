#!/usr/bin/env python3
"""
Syria3D (@Syria3d.sy) Viral 6-Block Syrian Caption Generator & Anti-Ban Linter.
Enforces every safety rule from the syria3d-covers-captions skill:
  - 6 structured blocks (Hook, Concrete Proof, Digital World Disclaimer, Follow+Comment CTA, Question, 5-10 Hashtags)
  - Zero URLs (http, www, .com, .run, etc.)
  - Zero giveaway/prize/money trigger words
  - Hook <= 90 chars (< 70 recommended), Total body <= 700 chars (300-600 ideal)
  - Exact number parity with on-screen counter when --expected-count is provided
"""

import argparse
import re
import sys
from pathlib import Path

BANNED_URL_PATTERNS = [
    r"https?://",
    r"\bwww\.",
    r"\b[a-z0-9-]+\.(com|net|org|io|run|app|me|co|fans|link|ly)\b",
]

BANNED_PRIZE_WORDS = [
    "giveaway",
    "you will win",
    "guaranteed",
    "free money",
    "cash prize",
    "اربح",
    "جائزة مالية",
    "جوائز مالية",
    "مضمون",
    "فلوس مجانية",
    "ربح مضمون",
]


def build_six_block_caption(
    hook: str,
    proof: str,
    question: str,
    hashtags: list[str] | None = None,
    official_handle: str = "@Syria3d.sy",
) -> str:
    clean_handle = official_handle if official_handle.startswith("@") else f"@{official_handle}"
    tags = hashtags or [
        "#سوريتنا_3D",
        "#Syria3d",
        "#سوريا",
        "#دمشق",
        "#حلب",
        "#حمص",
        "#اللاذقية",
        "#عالم_ثلاثي_الأبعاد",
    ]
    blocks = [
        hook.strip(),
        proof.strip(),
        "خريطة تفاعلية ثلاثية الأبعاد للمتابعين (عالم رقمي ترفيهي).",
        f"👇 تابع {clean_handle} واكتب اسم محافظتك بالتعليقات لينزل جندي باسمك وينبني بيتك 3D مجاناً — ورابط الموقع بالبايو لتدوّر ع يوزرك!",
        question.strip(),
        " ".join(t if t.startswith("#") else f"#{t}" for t in tags),
    ]
    return "\n\n".join(blocks) + "\n"


def lint_caption(text: str, expected_count: int | None = None) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    warnings: list[str] = []

    raw = text.strip()
    if not raw:
        return ["Caption is empty."], warnings

    lower = raw.lower()

    # 1. Zero URLs check
    for pat in BANNED_URL_PATTERNS:
        m = re.search(pat, lower)
        if m:
            errors.append(f"Banned URL/domain pattern detected ('{m.group(0)}'). Direct users verbally to 'الرابط بالبايو' only.")

    # 2. Zero giveaway / money words
    for word in BANNED_PRIZE_WORDS:
        if word in lower:
            errors.append(f"Banned giveaway/prize wording detected ('{word}') — triggers Instagram spam restrictions.")

    # 3. Block structure
    blocks = [b.strip() for b in re.split(r"\n\s*\n", raw) if b.strip()]
    if len(blocks) < 5 or len(blocks) > 7:
        warnings.append(f"Expected 6 caption blocks separated by blank lines; found {len(blocks)}.")

    # 4. Hook length
    first_line = raw.splitlines()[0].strip()
    if len(first_line) > 90:
        errors.append(f"Hook line is {len(first_line)} chars (hard max 90).")
    elif len(first_line) > 70:
        warnings.append(f"Hook line is {len(first_line)} chars (ideal < 70).")

    # 5. Total body length
    total_len = len(raw)
    if total_len > 700:
        errors.append(f"Total caption length is {total_len} chars (hard max 700).")
    elif total_len < 240:
        warnings.append(f"Total caption length is {total_len} chars (recommended 300-600).")

    # 6. Hashtags on last line only (5 to 10 tags)
    lines = [ln.strip() for ln in raw.splitlines() if ln.strip()]
    last_line = lines[-1] if lines else ""
    last_tags = re.findall(r"#[^\s#]+", last_line)
    if len(last_tags) < 5 or len(last_tags) > 10:
        errors.append(f"Last line must have 5-10 hashtags; found {len(last_tags)}.")
    for earlier_line in lines[:-1]:
        if re.search(r"#[^\s#]+", earlier_line):
            errors.append("Hashtags found before the last line — keep all hashtags on the final line only.")
            break

    # 7. Audience question check
    if "؟" not in raw and "?" not in raw:
        errors.append("Caption must include an engagement question ('؟' or '?') to spark comments.")

    # 8. Counter number parity check
    if expected_count is not None and expected_count > 0:
        plain_str = str(expected_count)
        comma_str = f"{expected_count:,}"
        if plain_str not in raw and comma_str not in raw:
            errors.append(
                f"Expected count ({comma_str}) does not appear in caption — keep exact parity with on-screen counter."
            )

    return errors, warnings


def main() -> int:
    parser = argparse.ArgumentParser(description="Syria3D (@Syria3d.sy) Caption Generator & Anti-Ban Linter")
    parser.add_argument("--check", type=Path, help="Existing caption file to lint")
    parser.add_argument("--hook", default="", help="Block 1 hook line with 1 emoji")
    parser.add_argument("--proof", default="", help="Block 2 concrete world proof")
    parser.add_argument("--question", default="", help="Block 5 Syrian-dialect audience question")
    parser.add_argument("--hashtags", default="", help="Comma-separated hashtags (5-10)")
    parser.add_argument("--expected-count", type=int, default=None, help="Verify exact count appears in caption")
    parser.add_argument("--out", type=Path, help="Output caption.txt path")
    args = parser.parse_args()

    if args.check:
        text = args.check.read_text(encoding="utf-8")
    else:
        if not (args.hook and args.proof and args.question):
            print("ERROR: Provide --check <file> OR --hook, --proof, and --question.", file=sys.stderr)
            return 2
        tags = [t.strip() for t in args.hashtags.split(",") if t.strip()] if args.hashtags else None
        text = build_six_block_caption(args.hook, args.proof, args.question, tags)
        if args.out:
            args.out.parent.mkdir(parents=True, exist_ok=True)
            args.out.write_text(text, encoding="utf-8")

    errors, warnings = lint_caption(text, args.expected_count)
    print(f"Caption length: {len(text.strip())} chars | Errors: {len(errors)} | Warnings: {len(warnings)}")
    for w in warnings:
        print(f"  WARN: {w}")
    for e in errors:
        print(f"  FAIL: {e}", file=sys.stderr)

    if errors:
        return 1
    print("PASS: Caption passed all @Syria3d.sy anti-ban checks.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
