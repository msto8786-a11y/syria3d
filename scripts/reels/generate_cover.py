#!/usr/bin/env python3
"""
Syria3D (@Syria3d.sy) Automated 1080x1920 Reel Cover Generator with Verified 3:4 Profile-Grid Safe Zone.
Follows syria3d-covers-captions skill strictly:
  - Separate 1080x1920 JPEG (never burned into video Frame 0)
  - Clean background frame from ?autoshoot=1&seekmode=1&nocap=1&t=<40%> (or --bg image)
  - Dark vertical contrast gradient (0.15 -> 0.55 at 45-60% -> 0.15)
  - Headline (2-5 Arabic words, <=2 lines, no commas/periods/links/@handles) + optional golden pill subline
  - Account tag @Syria3d.sy 250px above bottom edge
  - Programmatic Playwright getBoundingClientRect() verification inside 3:4 safe area (x: 70..1010, y: 240..1680)
"""

import argparse
import base64
import html
import re
import sys
import urllib.parse
from pathlib import Path

from playwright.sync_api import sync_playwright

SAFE_LEFT = 70
SAFE_RIGHT = 1010
SAFE_TOP = 240
SAFE_BOTTOM = 1680


def validate_title(title: str) -> None:
    clean = title.strip()
    if not clean:
        raise ValueError("Cover title cannot be empty.")
    if re.search(r"[.,،؛]|https?://|www\.|@", clean):
        raise ValueError(f"Cover title contains disallowed punctuation, link, or @handle: '{clean}'")
    words = [w for w in clean.split() if w]
    if len(words) < 2 or len(words) > 6:
        raise ValueError(f"Cover title should be 2-5 words (got {len(words)}): '{clean}'")


def build_cover_html(bg_data_url: str, title: str, subline: str, handle: str, font_px: int) -> str:
    safe_title = html.escape(title.strip())
    safe_sub = html.escape(subline.strip())
    safe_handle = html.escape(handle if handle.startswith("@") else f"@{handle}")
    sub_block = (
        f'<div id="subline">{safe_sub}</div>'
        if safe_sub
        else ""
    )
    return f"""<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@700;800;900&display=swap" rel="stylesheet" />
<style>
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  html, body {{
    width: 1080px;
    height: 1920px;
    overflow: hidden;
    font-family: 'Cairo', 'Noto Sans Arabic', 'DejaVu Sans', sans-serif;
    background: #0d131d;
  }}
  #bg {{
    position: absolute;
    inset: 0;
    width: 1080px;
    height: 1920px;
    object-fit: cover;
  }}
  #grad {{
    position: absolute;
    inset: 0;
    background: linear-gradient(
      180deg,
      rgba(20, 12, 4, 0.16) 0%,
      rgba(20, 12, 4, 0.56) 46%,
      rgba(20, 12, 4, 0.56) 60%,
      rgba(20, 12, 4, 0.22) 100%
    );
  }}
  #safe-box {{
    position: absolute;
    left: 70px;
    right: 70px;
    top: 240px;
    height: 1440px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    padding: 40px 24px 120px 24px;
  }}
  #title {{
    color: #fff7e6;
    font-size: {font_px}px;
    font-weight: 900;
    line-height: 1.15;
    text-shadow: 0 8px 34px rgba(0, 0, 0, 0.72), 0 4px 0 rgba(18, 12, 6, 0.65);
    max-width: 900px;
    word-break: break-word;
  }}
  #subline {{
    margin-top: 34px;
    background: #ffd27a;
    color: #1f160d;
    font-size: 44px;
    font-weight: 900;
    line-height: 1.2;
    padding: 16px 38px;
    border-radius: 999px;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
    max-width: 900px;
    white-space: nowrap;
  }}
  #handle {{
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    bottom: 255px;
    color: #fff7e6;
    background: rgba(18, 14, 10, 0.78);
    border: 3px solid rgba(255, 210, 122, 0.85);
    border-radius: 999px;
    padding: 10px 34px;
    font-size: 44px;
    font-weight: 800;
    direction: ltr;
    unicode-bidi: isolate;
    box-shadow: 0 10px 26px rgba(0, 0, 0, 0.5);
  }}
</style>
</head>
<body>
  <img id="bg" src="{bg_data_url}" alt="" />
  <div id="grad"></div>
  <div id="safe-box">
    <div id="title">{safe_title}</div>
    {sub_block}
  </div>
  <div id="handle">{safe_handle}</div>
</body>
</html>"""


def capture_clean_background(
    url: str,
    preset: str,
    gov: str,
    hood: str,
    time_of_day: str,
    dur: float,
    t_sec: float,
    out_bg: Path,
) -> Path:
    parsed = urllib.parse.urlparse(url)
    qs = dict(urllib.parse.parse_qsl(parsed.query))
    qs["autoshoot"] = "1"
    qs["seekmode"] = "1"
    qs["nocap"] = "1"
    qs["preset"] = preset
    qs["time"] = time_of_day
    qs["dur"] = f"{dur:.2f}"
    qs["t"] = f"{t_sec:.2f}"
    if gov:
        qs["gov"] = gov
    if hood:
        qs["hood"] = hood
    target_url = urllib.parse.urlunparse(parsed._replace(query=urllib.parse.urlencode(qs)))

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
        page.wait_for_function("() => window.ready === true && typeof window.seek === 'function'", timeout=45000)
        page.evaluate("() => document.fonts ? document.fonts.ready : Promise.resolve()")
        page.evaluate(f"() => window.seek({t_sec:.4f})")
        page.wait_for_timeout(120)
        out_bg.parent.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(out_bg), type="jpeg", quality=94)
        ctx.close()
        browser.close()
    return out_bg


def generate_cover(
    bg_path: Path,
    title: str,
    subline: str,
    handle: str,
    out_path: Path,
) -> dict:
    validate_title(title)
    b64 = base64.b64encode(bg_path.read_bytes()).decode("ascii")
    mime = "image/png" if bg_path.suffix.lower() == ".png" else "image/jpeg"
    bg_data_url = f"data:{mime};base64,{b64}"

    out_path.parent.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        ctx = browser.new_context(viewport={"width": 1080, "height": 1920}, device_scale_factor=1)
        page = ctx.new_page()

        best_metrics = None
        for font_px in (148, 134, 120, 108):
            html_str = build_cover_html(bg_data_url, title, subline, handle, font_px)
            page.set_content(html_str, wait_until="networkidle")
            page.evaluate("() => document.fonts ? document.fonts.ready : Promise.resolve()")
            page.wait_for_timeout(80)

            metrics = page.evaluate(
                """() => {
                  const getBox = (id) => {
                    const el = document.getElementById(id);
                    if (!el) return null;
                    const r = el.getBoundingClientRect();
                    const cs = getComputedStyle(el);
                    const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.15;
                    return {
                      left: r.left,
                      right: r.right,
                      top: r.top,
                      bottom: r.bottom,
                      width: r.width,
                      height: r.height,
                      lines: Math.round(r.height / Math.max(1, lh)),
                    };
                  };
                  return {
                    title: getBox('title'),
                    subline: getBox('subline'),
                    handle: getBox('handle'),
                  };
                }"""
            )
            tbox = metrics["title"]
            sbox = metrics["subline"]
            hbox = metrics["handle"]

            def in_safe(box: dict | None) -> bool:
                if not box:
                    return True
                return (
                    box["left"] >= SAFE_LEFT - 1
                    and box["right"] <= SAFE_RIGHT + 1
                    and box["top"] >= SAFE_TOP - 1
                    and box["bottom"] <= SAFE_BOTTOM + 1
                )

            ok_lines = tbox["lines"] <= 2
            ok_boxes = in_safe(tbox) and in_safe(sbox) and in_safe(hbox)
            best_metrics = {**metrics, "font_px": font_px, "safe_verified": ok_boxes and ok_lines}
            if ok_lines and ok_boxes:
                break

        if not best_metrics or not best_metrics["safe_verified"]:
            ctx.close()
            browser.close()
            raise RuntimeError(f"Cover safe-zone check failed: {best_metrics}")

        page.screenshot(path=str(out_path), type="jpeg", quality=94)
        ctx.close()
        browser.close()

    return best_metrics


def main() -> int:
    parser = argparse.ArgumentParser(description="Syria3D (@Syria3d.sy) 3:4 Safe-Zone Reel Cover Generator")
    parser.add_argument("--bg", type=Path, help="Existing clean background image (skips live capture)")
    parser.add_argument("--url", default="https://syria3d-map.cloud.run", help="Live Syria3D URL for ?nocap capture")
    parser.add_argument("--preset", default="battle-arena", choices=["battle-arena", "growth-story", "house-spotlight", "neighborhood-tour"])
    parser.add_argument("--gov", default="")
    parser.add_argument("--hood", default="")
    parser.add_argument("--time", default="day", choices=["day", "sunset", "night"])
    parser.add_argument("--dur", type=float, default=22.0)
    parser.add_argument("--t", type=float, default=None, help="Timestamp to capture (default: 40% of --dur)")
    parser.add_argument("--title", required=True, help="2-5 Arabic words headline (no commas/periods/links)")
    parser.add_argument("--subline", default="", help="Optional golden pill subline")
    parser.add_argument("--handle", default="@Syria3d.sy")
    parser.add_argument("--out", type=Path, required=True, help="Output cover.jpg path")
    args = parser.parse_args()

    bg_path = args.bg
    if not bg_path:
        capture_t = args.t if args.t is not None else round(args.dur * 0.4, 2)
        bg_path = args.out.parent / ".cover_bg_nocap.jpg"
        print(f"Capturing clean ?nocap=1 3D background at t={capture_t}s...")
        capture_clean_background(
            url=args.url,
            preset=args.preset,
            gov=args.gov,
            hood=args.hood,
            time_of_day=args.time,
            dur=args.dur,
            t_sec=capture_t,
            out_bg=bg_path,
        )

    metrics = generate_cover(bg_path, args.title, args.subline, args.handle, args.out)
    print(f"PASS: 1080x1920 cover verified inside 3:4 safe zone (font={metrics['font_px']}px, lines={metrics['title']['lines']}): {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
