import React, { useEffect, useState } from 'react';
import { Crown, ExternalLink, Flame, MapPin, Swords, Timer, X } from 'lucide-react';
import {
  GOVERNORATES,
  getMsUntilNextDamascusRound,
  type GovernorateId,
  type HouseRecord,
} from '../data/syriaData';
import { soundEngine } from '../utils/soundEffects';

export interface GovernorateBattleRow {
  govId: GovernorateId;
  name: string;
  accentColor: string;
  housesCount: number;
  rallyVotes: number;
  totalScore: number;
}

interface GovernorateBattleModalProps {
  isOpen: boolean;
  roundId: string;
  standings: GovernorateBattleRow[];
  userVotedGovId: GovernorateId | null;
  officialInstagram: string;
  houses: HouseRecord[];
  onVoteGovernorate: (govId: GovernorateId) => Promise<void>;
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

export const GovernorateBattleModal: React.FC<GovernorateBattleModalProps> = ({
  isOpen,
  roundId,
  standings,
  userVotedGovId,
  officialInstagram,
  onVoteGovernorate,
  onEnterGovernorate,
  onClose,
}) => {
  const [msLeft, setMsLeft] = useState(() => getMsUntilNextDamascusRound());
  const [votingGov, setVotingGov] = useState<GovernorateId | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setMsLeft(getMsUntilNextDamascusRound());
    const id = window.setInterval(() => {
      setMsLeft(getMsUntilNextDamascusRound());
    }, 1000);
    return () => window.clearInterval(id);
  }, [isOpen]);

  if (!isOpen) return null;

  const maxScore = Math.max(1, standings[0]?.totalScore || 1);
  const leader = standings[0];
  const cleanIg = officialInstagram.replace(/^@/, '').trim() || 'Syria3d.sy';
  const igUrl = `https://www.instagram.com/${encodeURIComponent(cleanIg)}/`;

  const handleVote = async (govId: GovernorateId) => {
    if (votingGov) return;
    setVotingGov(govId);
    setErrorMsg(null);
    try {
      await onVoteGovernorate(govId);
      soundEngine.playSuccessChime();
    } catch (err) {
      setErrorMsg(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'تعذر تسجيل دعمك حالياً. سجّل الدخول بحساب Google ثم حاول مجدداً.',
      );
    } finally {
      setVotingGov(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      dir="rtl"
    >
      <div className="custom-scroll relative max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-amber-500/40 bg-[#111822] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-[#f5f2eb] shadow-2xl sm:rounded-2xl sm:p-6">
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق"
          className="absolute left-4 top-4 flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-[#1a2330] text-slate-300 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400">
            <Swords className="h-6 w-6" />
          </div>
          <div>
            <h2 className="font-display text-lg font-extrabold text-white sm:text-xl">
              تحدي المحافظات السورية
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>جولة {roundId}</span>
              <span>·</span>
              <span className="inline-flex items-center gap-1 font-bold text-amber-300 tabular-nums">
                <Timer className="h-3.5 w-3.5" />
                تنتهي خلال {formatCountdown(msLeft)}
              </span>
            </div>
          </div>
        </div>

        {/* Leading Governorate Banner */}
        {leader && leader.totalScore > 0 && (
          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-amber-400/40 bg-gradient-to-l from-amber-500/20 via-amber-500/10 to-[#18212e] p-3.5">
            <div className="flex items-center gap-2.5">
              <Crown className="h-6 w-6 shrink-0 text-amber-400" />
              <div>
                <div className="text-[11px] font-semibold text-amber-200">المتصدرة حالياً بالتاج الذهبي</div>
                <div className="font-display text-base font-extrabold text-white">
                  {leader.name}{' '}
                  <span className="text-xs font-bold text-amber-300 tabular-nums">
                    ({leader.totalScore} نقطة)
                  </span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                soundEngine.playWhoosh();
                onEnterGovernorate(leader.govId);
                onClose();
              }}
              className="shrink-0 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
            >
              زيارة الحي
            </button>
          </div>
        )}

        {/* How points work + Viral CTA */}
        <div className="mt-3 rounded-xl border border-white/10 bg-[#17202c] p-3 text-xs leading-relaxed text-slate-300">
          <div className="flex items-center gap-1.5 font-bold text-amber-300">
            <Flame className="h-3.5 w-3.5" />
            <span>كيف ترفع نقاط محافظتك؟</span>
          </div>
          <p className="mt-1">
            كل بيت يُبنى في محافظتك يعطيها <strong>+3 نقاط</strong>، وكل صوت دعم يومي يعطيها{' '}
            <strong>+1 نقطة</strong> — وتظهر المحافظة المتصدرة بـ <strong>تاج ذهبي ثلاثي الأبعاد</strong> على خريطة سوريا!
          </p>
        </div>

        {errorMsg && (
          <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-950/50 p-2.5 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}

        {/* Standings List */}
        <div className="mt-4 space-y-2.5">
          {standings.map((row, index) => {
            const pct = Math.max(4, Math.round((row.totalScore / maxScore) * 100));
            const isVoted = userVotedGovId === row.govId;
            const isBusy = votingGov === row.govId;
            const govDef = GOVERNORATES.find((g) => g.id === row.govId);

            return (
              <div
                key={row.govId}
                className={`rounded-xl border p-3 transition-colors ${
                  isVoted
                    ? 'border-emerald-400/50 bg-emerald-950/25'
                    : index === 0 && row.totalScore > 0
                      ? 'border-amber-400/40 bg-[#18212e]'
                      : 'border-white/10 bg-[#151d28]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold tabular-nums ${
                        index === 0
                          ? 'bg-amber-400 text-slate-950'
                          : index === 1
                            ? 'bg-slate-300 text-slate-950'
                            : index === 2
                              ? 'bg-amber-700 text-white'
                              : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      {index + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-bold text-white">{row.name}</span>
                        {index === 0 && row.totalScore > 0 && (
                          <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400 tabular-nums">
                        {row.housesCount} بيت · {row.rallyVotes} دعم اليوم · {govDef?.landmarkName}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={Boolean(votingGov)}
                      onClick={() => void handleVote(row.govId)}
                      className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors disabled:opacity-50 ${
                        isVoted
                          ? 'border border-emerald-400/50 bg-emerald-500/25 text-emerald-200'
                          : 'bg-amber-500/20 text-amber-300 hover:bg-amber-500 hover:text-slate-950'
                      }`}
                    >
                      {isBusy ? '...' : isVoted ? 'تم الدعم ✓' : 'ادعم ⚔️'}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playWhoosh();
                        onEnterGovernorate(row.govId);
                        onClose();
                      }}
                      aria-label={`دخول ${row.name}`}
                      className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-white/15 bg-[#1d2736] text-slate-300 hover:border-amber-400 hover:text-white"
                    >
                      <MapPin className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="mt-2 flex items-center gap-2">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${pct}%`, backgroundColor: row.accentColor }}
                    />
                  </div>
                  <span className="w-12 text-left text-xs font-extrabold text-amber-300 tabular-nums">
                    {row.totalScore}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Instagram Viral CTA */}
        <a
          href={igUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/15 py-2.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25 transition-colors"
        >
          <ExternalLink className="h-4 w-4" />
          <span>علّق باسم محافظتك على آخر ريلز في {officialInstagram}</span>
        </a>
      </div>
    </div>
  );
};
