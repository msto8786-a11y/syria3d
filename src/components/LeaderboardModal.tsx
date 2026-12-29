import React, { useMemo, useState } from 'react';
import {
  Crown,
  ExternalLink,
  HelpCircle,
  Home,
  Navigation,
  Search,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import {
  getGovernorateById,
  getNeighborhoodById,
  type GovernorateId,
  type HouseRecord,
} from '../data/syriaData';
import type { GovernorateBattleRow } from './GovernorateBattleModal';
import { soundEngine } from '../utils/soundEffects';

interface LeaderboardModalProps {
  isOpen: boolean;
  initialTab?: 'residents' | 'governorates' | 'howto';
  houses: HouseRecord[];
  battleStandings: GovernorateBattleRow[];
  officialInstagram: string;
  onFlyToHouse: (house: HouseRecord) => void;
  onEnterGovernorate: (govId: GovernorateId) => void;
  onOpenBuildHouse: () => void;
  onClose: () => void;
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  isOpen,
  initialTab = 'residents',
  houses,
  battleStandings,
  officialInstagram,
  onFlyToHouse,
  onEnterGovernorate,
  onOpenBuildHouse,
  onClose,
}) => {
  const [tab, setTab] = useState<'residents' | 'governorates' | 'howto'>(initialTab);
  const [queryText, setQueryText] = useState('');

  React.useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
    }
  }, [isOpen, initialTab]);

  const rankedHouses = useMemo(() => {
    const cleanQ = queryText.trim().replace(/^@+/, '').toLowerCase();
    const sorted = [...houses].sort((a, b) => {
      const aVip = (a.vipUpgrades?.length || 0) * 10 + (a.floors || 1);
      const bVip = (b.vipUpgrades?.length || 0) * 10 + (b.floors || 1);
      if (bVip !== aVip) return bVip - aVip;
      return a.instagramHandle.localeCompare(b.instagramHandle);
    });
    if (!cleanQ) return sorted.slice(0, 50);
    return sorted
      .filter((h) => h.instagramHandle.toLowerCase().includes(cleanQ))
      .slice(0, 50);
  }, [houses, queryText]);

  if (!isOpen) return null;

  const cleanIg = officialInstagram.replace(/^@/, '').trim() || 'Syria3d.sy';
  const igUrl = `https://www.instagram.com/${encodeURIComponent(cleanIg)}/`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      dir="rtl"
    >
      <div className="custom-scroll relative max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-white/15 bg-[#121923] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-[#f5f2eb] shadow-2xl sm:rounded-2xl sm:p-6">
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق"
          className="absolute left-4 top-4 flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-[#1a2330] text-slate-300 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400">
            <Trophy className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-extrabold text-white">المتصدرين · دوّر بيتك</h2>
            <p className="text-xs text-slate-400 tabular-nums">
              إجمالي البيوت المبنية حالياً: {houses.length} بيت في سوريا 3D
            </p>
          </div>
        </div>

        {/* Tabs */}
        <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl bg-[#0e141d] p-1">
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              setTab('residents');
            }}
            className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors ${
              tab === 'residents'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            دوّر بيتك ({houses.length})
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              setTab('governorates');
            }}
            className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors ${
              tab === 'governorates'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            ترتيب المحافظات
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              setTab('howto');
            }}
            className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors ${
              tab === 'howto'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            كيف يطلع بيتي؟
          </button>
        </div>

        {tab === 'residents' && (
          <div className="mt-4 space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                dir="ltr"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="@username — اكتب حساب إنستغرام للبحث عن بيتك"
                className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#18212e] pr-10 pl-3 py-2 text-left text-sm text-white placeholder:text-right placeholder:text-slate-400 focus:border-amber-400 focus:outline-none"
              />
            </div>

            {rankedHouses.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-[#17202c] p-5 text-center">
                <Home className="mx-auto h-7 w-7 text-amber-400/70" />
                <p className="mt-2 text-xs font-semibold text-slate-300">
                  {queryText.trim()
                    ? `لم نجد بيتاً باسم "${queryText.trim()}" بعد.`
                    : 'لا توجد بيوت مبنية بعد — كن أول من يبني بيته في حارته!'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenBuildHouse();
                  }}
                  className="mt-3 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
                >
                  ابنِ بيتك الآن مجاناً
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {rankedHouses.map((house, idx) => {
                  const gov = getGovernorateById(house.governorateId);
                  const hood = getNeighborhoodById(house.governorateId, house.neighborhoodId);
                  const isVip = (house.vipUpgrades?.length || 0) > 0 || house.floors > 4;
                  return (
                    <div
                      key={house.id}
                      className={`flex items-center justify-between gap-2 rounded-xl border p-3 ${
                        isVip
                          ? 'border-amber-400/45 bg-amber-500/10'
                          : 'border-white/10 bg-[#161f2b]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10 text-xs font-bold text-amber-300 tabular-nums">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-bold text-white" dir="ltr">
                              {house.instagramHandle}
                            </span>
                            {isVip && <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-400" />}
                          </div>
                          <div className="truncate text-[11px] text-slate-400">
                            {gov.name} · حي {hood.name} · {house.floors} {house.floors === 1 ? 'طابق' : 'طوابق'}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playWhoosh();
                          onFlyToHouse(house);
                          onClose();
                        }}
                        className="flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-500 hover:text-slate-950 transition-colors"
                      >
                        <Navigation className="h-3.5 w-3.5" />
                        <span>طِر لبيته</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'governorates' && (
          <div className="mt-4 space-y-2">
            {battleStandings.map((row, idx) => (
              <div
                key={row.govId}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#161f2b] p-3"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs font-extrabold tabular-nums ${
                      idx === 0 ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <div>
                    <div className="flex items-center gap-1 text-sm font-bold text-white">
                      <span>{row.name}</span>
                      {idx === 0 && row.totalScore > 0 && <Crown className="h-3.5 w-3.5 text-amber-400" />}
                    </div>
                    <div className="text-[11px] text-slate-400 tabular-nums">
                      {row.housesCount} بيت · {row.rallyVotes} دعم اليوم · المجموع {row.totalScore} نقطة
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playWhoosh();
                    onEnterGovernorate(row.govId);
                    onClose();
                  }}
                  className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-500 hover:text-slate-950"
                >
                  ادخل الحي
                </button>
              </div>
            ))}
          </div>
        )}

        {tab === 'howto' && (
          <div className="mt-4 space-y-3 text-xs leading-relaxed text-slate-200">
            <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-amber-300">
                <HelpCircle className="h-4 w-4" />
                <span>3 خطوات ليطلع بيتك في سوريا 3D مجاناً</span>
              </div>
              <ol className="mt-2.5 list-decimal space-y-2 pr-4">
                <li>
                  تابع حسابنا الرسمي <strong dir="ltr">{officialInstagram}</strong> على إنستغرام وعلّق على آخر ريلز باسم محافظتك.
                </li>
                <li>
                  ادخل محافظتك وحيّك من الخريطة، واضغط <strong>«ابنِ بيتي»</strong> واكتب اسم حسابك لتأكيد المتابعة وبناء بيتك ثلاثي الأبعاد فوراً.
                </li>
                <li>
                  خصّص شكلك مجاناً، سلّم على جيرانك، ادعم محافظتك في <strong>تحدي المحافظات</strong>، وشارك رابط بيتك المباشر مع أصدقائك!
                </li>
              </ol>
            </div>

            <div className="rounded-xl border border-emerald-400/30 bg-emerald-950/25 p-3.5 text-emerald-100">
              <div className="font-bold text-emerald-300">تحدي المنشن (4×4) للميزات المجانية</div>
              <p className="mt-1 text-[11px] leading-relaxed">
                منشن 4 من أصدقائك تحت آخر ريلز في <span dir="ltr">{officialInstagram}</span> ليرفعوا محافظتكم ويبنوا بيوتهم بجانبك — أصحاب أعلى تفاعل يحصلون على تطويرات VIP مجانية وظهور خاص في ريلز الحساب!
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <a
                href={igUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#1a2330] py-2.5 text-xs font-bold text-white hover:border-amber-400/50"
              >
                <ExternalLink className="h-4 w-4 text-amber-400" />
                <span>فتح {officialInstagram}</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenBuildHouse();
                }}
                className="flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
              >
                <Home className="h-4 w-4" />
                <span>ابنِ بيتك الآن</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
