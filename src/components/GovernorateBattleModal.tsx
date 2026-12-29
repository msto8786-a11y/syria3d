import React, { useEffect, useRef, useState } from 'react';
import { Crown, ExternalLink, Flame, MapPin, Shield, Swords, Timer, X } from 'lucide-react';
import {
  getGovernorateById,
  getMsUntilNextDamascusRound,
  type BattleDropEntry,
  type GovernorateId,
} from '../data/syriaData';
import { soundEngine } from '../utils/soundEffects';

export interface GovernorateBattleRow {
  govId: GovernorateId;
  name: string;
  accentColor: string;
  housesCount: number;
  rallySoldiers: number;
  totalScore: number;
}

interface GovernorateBattleModalProps {
  isOpen: boolean;
  roundId: string;
  standings: GovernorateBattleRow[];
  recentDrops: BattleDropEntry[];
  totalSoldiers: number;
  defaultActorName?: string;
  officialInstagram: string;
  onDropSoldier: (govId: GovernorateId, actorName?: string) => Promise<void>;
  onEnterGovernorate: (govId: GovernorateId) => void;
  onClose: () => void;
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

interface ArenaUnit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  govId: GovernorateId;
  size: number;
  pulse: number;
}

export const GovernorateBattleModal: React.FC<GovernorateBattleModalProps> = ({
  isOpen,
  roundId,
  standings,
  recentDrops,
  totalSoldiers,
  defaultActorName,
  officialInstagram,
  onDropSoldier,
  onEnterGovernorate,
  onClose,
}) => {
  const [msLeft, setMsLeft] = useState(() => getMsUntilNextDamascusRound());
  const [actorInput, setActorInput] = useState(defaultActorName || '');
  const [busyGov, setBusyGov] = useState<GovernorateId | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const unitsRef = useRef<ArenaUnit[]>([]);
  const burstRef = useRef<{ x: number; y: number; color: string; r: number; alpha: number }[]>([]);

  useEffect(() => {
    if (defaultActorName && !actorInput) {
      setActorInput(defaultActorName);
    }
  }, [defaultActorName, actorInput]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setInterval(() => {
      setMsLeft(getMsUntilNextDamascusRound());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen]);

  // Seed / sync animated battle soldiers in the live arena stage
  useEffect(() => {
    if (!isOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;

    // Build base coordinates around the arena perimeter for each governorate
    const bases = new Map<GovernorateId, { x: number; y: number; color: string; name: string }>();
    standings.forEach((row, idx) => {
      const ang = (idx / Math.max(1, standings.length)) * Math.PI * 2 - Math.PI / 2;
      bases.set(row.govId, {
        x: cx + Math.cos(ang) * (w * 0.39),
        y: cy + Math.sin(ang) * (h * 0.37),
        color: row.accentColor,
        name: row.name,
      });
    });

    // Rebuild soldier swarm proportional to governorate scores (capped at 72 smooth 60fps units)
    const desiredUnits: ArenaUnit[] = [];
    const totalPts = standings.reduce((s, r) => s + r.totalScore, 0);
    standings.forEach((row) => {
      const base = bases.get(row.govId);
      if (!base) return;
      const share = totalPts > 0 ? Math.round((row.totalScore / totalPts) * 64) : 4;
      const count = row.totalScore > 0 ? Math.max(2, Math.min(20, share)) : 2;
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const rad = 12 + Math.random() * 48;
        desiredUnits.push({
          x: base.x + Math.cos(a) * rad * 0.5,
          y: base.y + Math.sin(a) * rad * 0.5,
          vx: (cx - base.x) * 0.008 + (Math.random() - 0.5) * 0.9,
          vy: (cy - base.y) * 0.008 + (Math.random() - 0.5) * 0.9,
          color: row.accentColor,
          govId: row.govId,
          size: row.totalScore > 0 ? 4.2 : 3.2,
          pulse: Math.random() * Math.PI * 2,
        });
      }
    });
    unitsRef.current = desiredUnits;

    let raf = 0;
    let t = 0;
    const render = () => {
      t += 0.035;
      ctx.fillStyle = '#0b1220';
      ctx.fillRect(0, 0, w, h);

      // Subtle arena rings
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.14)';
      ctx.lineWidth = 1;
      [34, 68, 108].forEach((r) => {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      });

      // Center golden crown target ring
      ctx.fillStyle = 'rgba(251, 191, 36, 0.12)';
      ctx.beginPath();
      ctx.arc(cx, cy, 24 + Math.sin(t * 2) * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Governorate bases
      bases.forEach((b) => {
        ctx.fillStyle = b.color;
        ctx.globalAlpha = 0.25;
        ctx.beginPath();
        ctx.arc(b.x, b.y, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.font = 'bold 11px Cairo, sans-serif';
        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'center';
        ctx.fillText(b.name, b.x, b.y + 24);
      });

      // Update & draw marching soldiers
      const units = unitsRef.current;
      for (let i = 0; i < units.length; i++) {
        const u = units[i];
        const dx = cx - u.x;
        const dy = cy - u.y;
        const dist = Math.hypot(dx, dy) || 1;
        // Orbit & skirmish around the central crown zone
        const desiredDist = 26;
        const radialForce = (dist - desiredDist) * 0.0028;
        u.vx += (dx / dist) * radialForce - (dy / dist) * 0.035 + (Math.random() - 0.5) * 0.12;
        u.vy += (dy / dist) * radialForce + (dx / dist) * 0.035 + (Math.random() - 0.5) * 0.12;
        u.vx *= 0.94;
        u.vy *= 0.94;
        u.x = Math.max(10, Math.min(w - 10, u.x + u.vx));
        u.y = Math.max(10, Math.min(h - 10, u.y + u.vy));

        ctx.fillStyle = u.color;
        ctx.beginPath();
        ctx.arc(u.x, u.y, u.size + Math.sin(t * 3 + u.pulse) * 0.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(u.x, u.y - 1, u.size * 0.32, 0, Math.PI * 2);
        ctx.fill();
      }

      // Shockwave bursts when new soldiers drop
      const bursts = burstRef.current;
      for (let i = bursts.length - 1; i >= 0; i--) {
        const br = bursts[i];
        br.r += 2.2;
        br.alpha -= 0.035;
        if (br.alpha <= 0) {
          bursts.splice(i, 1);
          continue;
        }
        ctx.strokeStyle = br.color;
        ctx.globalAlpha = br.alpha;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(br.x, br.y, br.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Crown glyph at center
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('👑', cx, cy + 1);
      ctx.textBaseline = 'alphabetic';

      raf = window.requestAnimationFrame(render);
    };

    raf = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(raf);
  }, [isOpen, standings]);

  if (!isOpen) return null;

  const leader = standings[0];
  const maxScore = Math.max(1, leader?.totalScore || 1);
  const cleanIg = officialInstagram.replace(/^@/, '').trim() || 'Syria3d.sy';
  const igUrl = `https://www.instagram.com/${encodeURIComponent(cleanIg)}/`;

  const handleDrop = async (govId: GovernorateId, accentColor: string) => {
    if (busyGov) return;
    setBusyGov(govId);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await onDropSoldier(govId, actorInput.trim() || undefined);
      soundEngine.playSuccessChime();
      const canvas = canvasRef.current;
      if (canvas) {
        burstRef.current.push({
          x: canvas.width / 2,
          y: canvas.height / 2,
          color: accentColor,
          r: 12,
          alpha: 0.95,
        });
      }
      setStatusMsg(`🔥 نزل جندي جديد لمحافظة ${getGovernorateById(govId).name} بساحة المعركة!`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ما قدرنا ننزّل الجندي هلق، جرّب بعد شوي.');
    } finally {
      setBusyGov(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      dir="rtl"
    >
      <div className="custom-scroll relative max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-amber-500/40 bg-[#121923] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-[#f5f2eb] shadow-2xl sm:rounded-2xl sm:p-6">
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق"
          className="absolute left-4 top-4 flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-[#1a2330] text-slate-300 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3 pl-10">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400">
            <Swords className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-white sm:text-xl">
              معركة المحافظات السورية الحية ⚔️
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              كل تعليق باسم محافظتك على ريل @{cleanIg} أو بيت جديد بينزّل جنود فوراً بساحة المعركة!
            </p>
          </div>
        </div>

        {/* Live Animated Battle Arena Stage */}
        <div className="mt-4 overflow-hidden rounded-2xl border border-amber-400/30 bg-[#0b1220]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0e1624] px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2">
              <Crown className="h-4 w-4 text-amber-400" />
              <span className="font-bold text-amber-200">
                {leader && leader.totalScore > 0
                  ? `المتصدّرة هلق: ${leader.name} (${leader.totalScore} نقطة)`
                  : 'الساحة مفتوحة — نزّل أول جندي لمحافظتك!'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300 tabular-nums">
                ⚔️ {totalSoldiers} جندي اليوم
              </span>
              <span
                className="flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-amber-300 tabular-nums"
                dir="ltr"
              >
                <Timer className="h-3 w-3" />
                {formatCountdown(msLeft)}
              </span>
            </div>
          </div>

          <canvas
            ref={canvasRef}
            width={620}
            height={215}
            className="block h-[195px] w-full sm:h-[215px]"
          />

          {/* Live Recent Soldier Drops Ticker */}
          {recentDrops.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto border-t border-white/10 bg-[#0e1624]/90 px-3 py-2 text-[11px]">
              <span className="shrink-0 font-bold text-amber-400">مباشر:</span>
              {recentDrops.slice(0, 5).map((d) => {
                const g = getGovernorateById(d.govId);
                return (
                  <span
                    key={d.id}
                    className="shrink-0 rounded-full border border-white/10 bg-[#18212e] px-2.5 py-0.5 text-slate-200"
                  >
                    <strong style={{ color: g.accentColor }}>{g.name}</strong> +{d.points} ({d.actor})
                  </span>
                );
              })}
            </div>
          )}
        </div>

        {/* Optional Quick Name for Soldier Drop (No Google Login Required!) */}
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-[#18212e] p-2.5">
          <Shield className="h-4 w-4 shrink-0 text-emerald-400" />
          <input
            type="text"
            value={actorInput}
            onChange={(e) => setActorInput(e.target.value)}
            placeholder="اسمك أو يوزرك (اختياري ليطلع بالبث المباشر للمعركة)"
            maxLength={35}
            className="min-h-[34px] flex-1 bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none"
          />
          <span className="text-[10px] text-emerald-300">بدون تسجيل دخول · جولة {roundId}</span>
        </div>

        {statusMsg && (
          <div className="mt-2.5 rounded-xl border border-emerald-500/40 bg-emerald-950/50 p-2.5 text-xs font-bold text-emerald-300">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="mt-2.5 rounded-xl border border-rose-500/40 bg-rose-950/50 p-2.5 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}

        {/* Governorates Standings & Instant Drop Buttons */}
        <div className="mt-3 space-y-2">
          {standings.map((row, idx) => {
            const pct = Math.max(5, Math.round((row.totalScore / maxScore) * 100));
            const isFirst = idx === 0 && row.totalScore > 0;
            return (
              <div
                key={row.govId}
                className={`rounded-xl border p-3 transition-colors ${
                  isFirst
                    ? 'border-amber-400/55 bg-amber-500/10'
                    : 'border-white/10 bg-[#18212e]/90'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs font-extrabold tabular-nums ${
                        isFirst
                          ? 'bg-amber-400 text-slate-950'
                          : idx === 1
                            ? 'bg-slate-300 text-slate-950'
                            : idx === 2
                              ? 'bg-amber-700 text-white'
                              : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <div>
                      <div className="flex items-center gap-1.5 text-sm font-bold text-white">
                        <span>{row.name}</span>
                        {isFirst && <Crown className="h-3.5 w-3.5 text-amber-400" />}
                      </div>
                      <div className="text-[11px] text-slate-400 tabular-nums">
                        {row.housesCount} بيت · {row.rallySoldiers} جندي اليوم
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="ml-1 text-sm font-extrabold text-amber-300 tabular-nums">
                      {row.totalScore} نقطة
                    </span>

                    <button
                      type="button"
                      disabled={busyGov !== null}
                      onClick={() => void handleDrop(row.govId, row.accentColor)}
                      className="flex min-h-[34px] items-center gap-1 rounded-lg bg-amber-500 px-3 py-1 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-50"
                    >
                      <Flame className="h-3.5 w-3.5" />
                      <span>{busyGov === row.govId ? 'عم ينزل...' : 'نزّل جندي'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playWhoosh();
                        onEnterGovernorate(row.govId);
                      }}
                      title={`فوت ع ${row.name}`}
                      className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-white/10 bg-[#121923] text-slate-300 hover:border-amber-400 hover:text-amber-300"
                    >
                      <MapPin className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${pct}%`, backgroundColor: row.accentColor }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Viral Reels CTA */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0e1520] p-3 text-xs text-slate-300">
          <span>بدك تدعم محافظتك أكتر؟ علّق باسمها على آخر ريل بحساب @{cleanIg}!</span>
          <a
            href={igUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-rose-500 px-3 py-1.5 font-bold text-white hover:opacity-90"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>روح ع @{cleanIg}</span>
          </a>
        </div>
      </div>
    </div>
  );
};
