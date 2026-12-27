import React, { useEffect, useRef, useState } from 'react';
import { Compass, EyeOff } from 'lucide-react';
import type { MiniMapLayout, MiniMapMarker, PlayerPose } from './Syria3DViewport';

interface NeighborhoodMiniMapProps {
  layout: MiniMapLayout | null;
  playerPoseRef: React.MutableRefObject<PlayerPose>;
  neighborhoodLabel: string;
  liteMode?: boolean;
  onSelectMarker: (marker: MiniMapMarker) => void;
}

export const NeighborhoodMiniMap: React.FC<NeighborhoodMiniMapProps> = ({
  layout,
  playerPoseRef,
  neighborhoodLabel,
  liteMode = false,
  onSelectMarker,
}) => {
  const [collapsed, setCollapsed] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 420 : false,
  );
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const size = 132;

  useEffect(() => {
    if (collapsed || !layout) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = liteMode ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;

    let rafId = 0;
    let lastDraw = 0;
    const intervalMs = liteMode ? 140 : 85;
    const span = Math.max(40, layout.halfSpan * 1.06);

    const toCanvasX = (wx: number) => ((wx / span) * 0.45 + 0.5) * size;
    const toCanvasY = (wz: number) => ((wz / span) * 0.45 + 0.5) * size;

    const draw = (now: number) => {
      rafId = requestAnimationFrame(draw);
      if (now - lastDraw < intervalMs) return;
      lastDraw = now;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      // Background
      ctx.fillStyle = '#0c131d';
      ctx.fillRect(0, 0, size, size);

      // Main cross streets & subtle perimeter ring
      const mid = size / 2;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(mid, 6);
      ctx.lineTo(mid, size - 6);
      ctx.moveTo(6, mid);
      ctx.lineTo(size - 6, mid);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(245, 185, 66, 0.2)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(mid, mid, size * 0.36, 0, Math.PI * 2);
      ctx.stroke();

      // Central landmark diamond
      ctx.fillStyle = '#f5b942';
      ctx.beginPath();
      ctx.moveTo(mid, mid - 5);
      ctx.lineTo(mid + 5, mid);
      ctx.lineTo(mid, mid + 5);
      ctx.lineTo(mid - 5, mid);
      ctx.closePath();
      ctx.fill();

      // Houses & Businesses markers
      for (let i = 0; i < layout.markers.length; i++) {
        const m = layout.markers[i];
        const cx = toCanvasX(m.x);
        const cy = toCanvasY(m.z);
        if (m.kind === 'business') {
          ctx.fillStyle = '#fbbf24';
          ctx.fillRect(cx - 3.5, cy - 3.5, 7, 7);
          ctx.strokeStyle = '#0b1220';
          ctx.lineWidth = 1;
          ctx.strokeRect(cx - 3.5, cy - 3.5, 7, 7);
        } else {
          ctx.fillStyle = '#34d399';
          ctx.beginPath();
          ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Live Player Marker (position + facing yaw)
      const pose = playerPoseRef.current;
      if (pose.walking) {
        const px = Math.max(8, Math.min(size - 8, toCanvasX(pose.x)));
        const py = Math.max(8, Math.min(size - 8, toCanvasY(pose.z)));

        // Subtle radar glow
        ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
        ctx.beginPath();
        ctx.arc(px, py, 8, 0, Math.PI * 2);
        ctx.fill();

        // Directional triangle (camera/avatar faces -sin(yaw), -cos(yaw) in world)
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(-pose.yaw);
        ctx.fillStyle = '#38bdf8';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(0, -6);
        ctx.lineTo(4.2, 4.5);
        ctx.lineTo(0, 2.2);
        ctx.lineTo(-4.2, 4.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [collapsed, layout, liteMode, playerPoseRef]);

  if (!layout) return null;

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = ((e.clientX - rect.left) / rect.width) * size;
    const clickY = ((e.clientY - rect.top) / rect.height) * size;
    const span = Math.max(40, layout.halfSpan * 1.06);

    let closest: MiniMapMarker | null = null;
    let bestDistSq = 18 * 18;

    for (let i = 0; i < layout.markers.length; i++) {
      const m = layout.markers[i];
      const cx = ((m.x / span) * 0.45 + 0.5) * size;
      const cy = ((m.z / span) * 0.45 + 0.5) * size;
      const dx = clickX - cx;
      const dy = clickY - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        closest = m;
      }
    }

    if (closest) {
      onSelectMarker(closest);
    }
  };

  if (collapsed) {
    return (
      <div className="pointer-events-auto fixed top-24 right-2.5 z-20 sm:top-24 sm:right-5">
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          aria-label="إظهار الخريطة المصغرة"
          className="flex min-h-[36px] items-center gap-1.5 rounded-xl border border-amber-400/40 bg-[#0e141d]/92 px-2.5 py-1.5 text-[11px] font-bold text-amber-300 shadow-xl hover:bg-[#18212e]"
        >
          <Compass className="h-3.5 w-3.5" />
          <span>خريطة الحي</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className="pointer-events-auto fixed top-24 right-2.5 z-20 flex flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e141d]/92 shadow-2xl sm:top-24 sm:right-5"
      dir="rtl"
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-2.5 py-1.5">
        <div className="flex min-w-0 items-center gap-1 text-[10px] font-bold text-amber-300">
          <Compass className="h-3 w-3 shrink-0" />
          <span className="max-w-[82px] truncate">{neighborhoodLabel}</span>
        </div>
        <button
          type="button"
          onClick={() => setCollapsed(true)}
          aria-label="إخفاء الخريطة المصغرة"
          className="text-slate-400 hover:text-white"
        >
          <EyeOff className="h-3 w-3" />
        </button>
      </div>

      <canvas
        ref={canvasRef}
        onClick={handleCanvasClick}
        style={{ width: size, height: size }}
        title="اضغط على أي نقطة للانتقال إليها"
        className="block cursor-pointer"
      />

      <div className="flex items-center justify-between border-t border-white/10 bg-[#0b1119] px-2 py-1 text-[9px] text-slate-300">
        <span className="flex items-center gap-1">
          <span className="inline-block h-2 w-2 rounded-full bg-emerald-400" />
          بيوت
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2 w-2 bg-amber-400" />
          محلات
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2 w-2 rounded-full bg-sky-400" />
          أنت
        </span>
      </div>
    </div>
  );
};
