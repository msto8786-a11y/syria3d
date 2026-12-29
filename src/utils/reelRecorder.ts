import type { ReelPresetId } from '../data/syriaData';

export interface ReelOverlayMeta {
  preset: ReelPresetId;
  headline: string;
  subline: string;
  officialHandle: string;
  durationSec?: number;
}

export interface ActiveReelRecording {
  stop: () => void;
  finished: Promise<Blob>;
}

export function isBrowserReelRecordingSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.captureStream === 'function'
  );
}

function pickSupportedMimeType(): string {
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const mime of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Captures a crisp 9:16 (720x1280) vertical Instagram Reel directly from the live 3D WebGL canvas
 * with Arabic broadcast overlays and automatic download upon completion.
 */
export function startAutomated916ReelRecording(
  sourceCanvas: HTMLCanvasElement,
  meta: ReelOverlayMeta,
  onProgress?: (pct: number) => void,
): ActiveReelRecording {
  const width = 720;
  const height = 1280;
  const durationMs = Math.max(4, Math.min(30, meta.durationSec ?? 12)) * 1000;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const ctx = outCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذر تهيئة مسجّل الفيديو 9:16.');
  }

  const stream = outCanvas.captureStream(30);
  const mimeType = pickSupportedMimeType();
  const recorder = mimeType
    ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4_500_000 })
    : new MediaRecorder(stream);

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  let rafId = 0;
  let stopped = false;
  const startTime = performance.now();
  const cleanHandle = meta.officialHandle.replace(/^@/, '').trim() || 'Syria3d.sy';

  const drawFrame = (now: number) => {
    if (stopped) return;
    const elapsed = now - startTime;
    const progress = Math.min(1, elapsed / durationMs);
    onProgress?.(Math.round(progress * 100));

    // Cover-crop the 3D WebGL canvas cleanly into 9:16 vertical aspect
    const sw = sourceCanvas.width || width;
    const sh = sourceCanvas.height || height;
    const targetAspect = width / height;
    const srcAspect = sw / sh;
    let sx = 0;
    let sy = 0;
    let sWidth = sw;
    let sHeight = sh;

    if (srcAspect > targetAspect) {
      sWidth = sh * targetAspect;
      sx = (sw - sWidth) / 2;
    } else {
      sHeight = sw / targetAspect;
      sy = (sh - sHeight) / 2;
    }

    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(sourceCanvas, sx, sy, sWidth, sHeight, 0, 0, width, height);

    // Subtle top and bottom cinema gradient vignettes
    const topGrad = ctx.createLinearGradient(0, 0, 0, 290);
    topGrad.addColorStop(0, 'rgba(8, 12, 22, 0.86)');
    topGrad.addColorStop(1, 'rgba(8, 12, 22, 0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, width, 290);

    const botGrad = ctx.createLinearGradient(0, height - 260, 0, height);
    botGrad.addColorStop(0, 'rgba(8, 12, 22, 0)');
    botGrad.addColorStop(1, 'rgba(8, 12, 22, 0.88)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, height - 260, width, 260);

    // Top brand badge (@Syria3d.sy)
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    drawRoundedRect(ctx, width / 2 - 175, 58, 350, 48, 24);
    ctx.fillStyle = 'rgba(14, 20, 29, 0.82)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.font = 'bold 24px Cairo, sans-serif';
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(`سوريتنا 3D  ·  @${cleanHandle}`, width / 2, 91);

    // Main Reel headline & subline
    ctx.font = '800 38px Cairo, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0,0,0,0.75)';
    ctx.shadowBlur = 14;
    ctx.fillText(meta.headline.slice(0, 42), width / 2, 168);

    ctx.font = '600 24px Cairo, sans-serif';
    ctx.fillStyle = '#fde68a';
    ctx.fillText(meta.subline.slice(0, 56), width / 2, 212);
    ctx.shadowBlur = 0;

    // Bottom viral CTA banner
    drawRoundedRect(ctx, 52, height - 150, width - 104, 72, 20);
    ctx.fillStyle = 'rgba(14, 20, 29, 0.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.font = 'bold 24px Cairo, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(`علّق باسم محافظتك على @${cleanHandle} ليطلع بيتك!`, width / 2, height - 106);

    // Progress bar at bottom
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fillRect(52, height - 54, width - 104, 8);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(52, height - 54, (width - 104) * progress, 8);

    if (progress >= 1) {
      stopRecording();
      return;
    }
    rafId = window.requestAnimationFrame(drawFrame);
  };

  let resolveFinished!: (blob: Blob) => void;
  const finished = new Promise<Blob>((resolve) => {
    resolveFinished = resolve;
  });

  const stopRecording = () => {
    if (stopped) return;
    stopped = true;
    window.cancelAnimationFrame(rafId);
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    stream.getTracks().forEach((tr) => tr.stop());
  };

  recorder.onstop = () => {
    const blob = new Blob(chunks, { type: mimeType || 'video/webm' });
    resolveFinished(blob);
  };

  recorder.start(250);
  rafId = window.requestAnimationFrame(drawFrame);

  return {
    stop: stopRecording,
    finished,
  };
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}
