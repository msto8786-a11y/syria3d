#!/usr/bin/env node
/**
 * Syria3D (@Syria3d.sy) Automated Programmatic 9:16 Reels Recorder
 *
 * Usage (via Google Antigravity or terminal):
 *   node scripts/record-reel.mjs --preset=battle-arena --time=day --duration=12 --out=reel-battle.mp4
 *   node scripts/record-reel.mjs --preset=house-spotlight --gov=damascus --hood=damascus-bab-touma --handle=@ahmad.sy
 *   node scripts/record-reel.mjs --preset=neighborhood-tour --gov=aleppo --hood=aleppo-citadel --time=night
 *
 * Requirements:
 *   - Playwright (`npm i -D playwright` or global playwright)
 *   - Optional `ffmpeg` on PATH to convert recorded WebM -> Instagram-ready H.264 MP4 (1080x1920)
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const opts = {
    url: 'https://syria3d-map.cloud.run',
    preset: 'battle-arena',
    gov: '',
    hood: '',
    handle: '',
    time: 'day',
    duration: 12,
    out: '',
  };
  for (const arg of argv.slice(2)) {
    const [k, ...rest] = arg.replace(/^--/, '').split('=');
    const v = rest.join('=');
    if (k in opts && v !== '') {
      opts[k] = k === 'duration' ? Math.max(4, Math.min(30, Number(v) || 12)) : v;
    }
  }
  if (!opts.out) {
    opts.out = `syria3d-reel-${opts.preset}-${Date.now()}.mp4`;
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv);
  let playwright;
  try {
    playwright = await import('playwright');
  } catch {
    console.error(
      'Playwright is not installed yet. Install it once with:\n  npx playwright install chromium && npm i -D playwright',
    );
    process.exit(1);
  }

  const target = new URL(opts.url);
  target.searchParams.set('autoshoot', '1');
  target.searchParams.set('preset', opts.preset);
  target.searchParams.set('time', opts.time);
  if (opts.gov) target.searchParams.set('gov', opts.gov);
  if (opts.hood) target.searchParams.set('hood', opts.hood);
  if (opts.handle) target.searchParams.set('handle', opts.handle.replace(/^@+/, ''));

  const outDir = path.resolve(process.cwd(), 'reels-output');
  fs.mkdirSync(outDir, { recursive: true });
  const tempVideoDir = path.join(outDir, '.tmp-video');
  fs.mkdirSync(tempVideoDir, { recursive: true });

  console.log(`🎬 Recording 9:16 Syria3D Reel (${opts.preset}, ${opts.duration}s)...`);
  console.log(`🌐 URL: ${target.toString()}`);

  const browser = await playwright.chromium.launch({
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
    ],
  });

  const context = await browser.newContext({
    viewport: { width: 1080, height: 1920 },
    deviceScaleFactor: 1,
    recordVideo: {
      dir: tempVideoDir,
      size: { width: 1080, height: 1920 },
    },
  });

  const page = await context.newPage();
  await page.goto(target.toString(), { waitUntil: 'networkidle', timeout: 45000 });
  // Give Three.js 2 seconds to finish building geometry and textures before filming
  await page.waitForTimeout(2000);
  await page.waitForTimeout(opts.duration * 1000);

  const video = page.video();
  await context.close();
  await browser.close();

  const rawWebmPath = await video.path();
  const finalOutPath = path.resolve(outDir, path.basename(opts.out));

  if (finalOutPath.endsWith('.mp4')) {
    try {
      execFileSync(
        'ffmpeg',
        [
          '-y',
          '-i',
          rawWebmPath,
          '-c:v',
          'libx264',
          '-pix_fmt',
          'yuv420p',
          '-preset',
          'medium',
          '-crf',
          '20',
          '-movflags',
          '+faststart',
          finalOutPath,
        ],
        { stdio: 'inherit' },
      );
      fs.rmSync(rawWebmPath, { force: true });
      console.log(`✅ Ready-to-post 9:16 MP4 Reel saved: ${finalOutPath}`);
    } catch {
      const webmFallback = finalOutPath.replace(/\.mp4$/, '.webm');
      fs.renameSync(rawWebmPath, webmFallback);
      console.log(`✅ 9:16 WebM Reel saved (install ffmpeg for MP4): ${webmFallback}`);
    }
  } else {
    fs.renameSync(rawWebmPath, finalOutPath);
    console.log(`✅ 9:16 Reel saved: ${finalOutPath}`);
  }
}

main().catch((err) => {
  console.error('Reel recording failed:', err);
  process.exit(1);
});
