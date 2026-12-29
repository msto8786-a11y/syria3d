import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Crown,
  ExternalLink,
  HelpCircle,
  Home,
  Loader2,
  Navigation,
  Search,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import {
  GOVERNORATES,
  getGovernorateById,
  getNeighborhoodById,
  type GovernorateId,
  type HouseRecord,
} from '../data/syriaData';
import { searchHousesOnline, type HouseSearchResponse } from '../services/firebase';
import type { GovernorateBattleRow } from './GovernorateBattleModal';
import { soundEngine } from '../utils/soundEffects';

interface LeaderboardModalProps {
  isOpen: boolean;
  initialTab?: 'residents' | 'governorates' | 'howto';
  topHouses: HouseRecord[];
  totalHousesCount: number;
  battleStandings: GovernorateBattleRow[];
  officialInstagram: string;
  onFlyToHouse: (house: HouseRecord) => void;
  onEnterGovernorate: (govId: GovernorateId) => void;
  onAutoClaimHouse: (cleanHandle: string, govId: GovernorateId) => Promise<void>;
  onOpenBuildHouse: (prefillHandle?: string) => void;
  onClose: () => void;
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  isOpen,
  initialTab = 'residents',
  topHouses,
  totalHousesCount,
  battleStandings,
  officialInstagram,
  onFlyToHouse,
  onEnterGovernorate,
  onAutoClaimHouse,
  onOpenBuildHouse,
  onClose,
}) => {
  const [tab, setTab] = useState<'residents' | 'governorates' | 'howto'>(initialTab);
  const [queryText, setQueryText] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<HouseSearchResponse | null>(null);
  const [quickGovId, setQuickGovId] = useState<GovernorateId>('damascus');
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      setClaimError(null);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen || tab !== 'residents') return;
    const trimmed = queryText.trim().replace(/^@+/, '');
    if (!trimmed) {
      setSearchResult(null);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    setClaimError(null);
    const timer = window.setTimeout(async () => {
      try {
        const res = await searchHousesOnline(trimmed);
        if (!cancelled) {
          setSearchResult(res);
        }
      } catch {
        if (!cancelled) {
          const lower = trimmed.toLowerCase();
          setSearchResult({
            exactMatch:
              topHouses.find((h) => h.instagramHandle.replace(/^@+/, '').toLowerCase() === lower) || null,
            results: topHouses.filter((h) => h.instagramHandle.toLowerCase().includes(lower)),
            inFollowerSheet: false,
            matchCount: 0,
            cleanHandle: trimmed,
          });
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, tab, queryText, topHouses]);

  if (!isOpen) return null;

  const cleanIg = officialInstagram.replace(/^@/, '').trim() || 'Syria3d.sy';
  const igUrl = `https://www.instagram.com/${encodeURIComponent(cleanIg)}/`;
  const displayedHouses = queryText.trim()
    ? searchResult?.results || []
    : topHouses.slice(0, 40);

  const handleInstantClaim = async () => {
    const clean = searchResult?.cleanHandle || queryText.trim().replace(/^@+/, '');
    if (!clean || claiming) return;
    setClaiming(true);
    setClaimError(null);
    try {
      await onAutoClaimHouse(clean, quickGovId);
    } catch (err) {
      setClaimError(err instanceof Error ? err.message : 'ما قدرنا نبني البيت هلق، جرّب مرة تانية.');
    } finally {
      setClaiming(false);
    }
  };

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

        {/* Header */}
        <div className="flex items-center gap-3 pl-10">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400">
            <Trophy className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-white sm:text-xl">
              دوّر ع بيتك والمتصدرين
            </h2>
            <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
              أكثر من {totalHousesCount.toLocaleString('en-US')} بيت سوري مبني على الخريطة
            </p>
          </div>
        </div>

        {/* Tabs */}
        <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl bg-[#0e1520] p-1">
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              setTab('residents');
            }}
            className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors ${
              tab === 'residents'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Search className="h-3.5 w-3.5" />
            <span>دوّر ع بيتك</span>
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              setTab('governorates');
            }}
            className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors ${
              tab === 'governorates'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Crown className="h-3.5 w-3.5" />
            <span>المحافظات</span>
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              setTab('howto');
            }}
            className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors ${
              tab === 'howto'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <HelpCircle className="h-3.5 w-3.5" />
            <span>كيف يطلع بيتي؟</span>
          </button>
        </div>

        {/* TAB 1: Instant Search + Auto-Build from Google Sheet */}
        {tab === 'residents' && (
          <div className="mt-4 space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                dir="ltr"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="اكتب يوزرك بإنستغرام بدون أو مع @ ..."
                className="min-h-[44px] w-full rounded-xl border border-white/15 bg-[#18212e] pr-10 pl-10 text-left text-sm text-white placeholder:text-right placeholder:text-slate-400 focus:border-amber-400 focus:outline-none"
              />
              {searching && (
                <Loader2 className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-amber-400" />
              )}
            </div>

            {/* Exact Match Found -> 1-Tap Fly Straight to House */}
            {searchResult?.exactMatch && (
              <div className="rounded-2xl border border-amber-400/55 bg-gradient-to-br from-amber-500/15 to-emerald-500/10 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-amber-300">🎉 لقينا بيتك يا بطل!</div>
                    <div className="mt-0.5 font-display text-base font-extrabold text-white" dir="ltr">
                      {searchResult.exactMatch.instagramHandle}
                    </div>
                    <div className="text-xs text-slate-300">
                      {getGovernorateById(searchResult.exactMatch.governorateId).name} · حي{' '}
                      {
                        getNeighborhoodById(
                          searchResult.exactMatch.governorateId,
                          searchResult.exactMatch.neighborhoodId,
                        ).name
                      }
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playWhoosh();
                      onFlyToHouse(searchResult.exactMatch!);
                    }}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-lg hover:bg-amber-400"
                  >
                    <Navigation className="h-4 w-4" />
                    <span>طير ع بيتي هلق!</span>
                  </button>
                </div>
              </div>
            )}

            {/* Found in Google Sheet Column A -> Instant Automatic House Build Without Google Login! */}
            {!searchResult?.exactMatch && searchResult?.inFollowerSheet && (
              <div className="rounded-2xl border border-emerald-400/55 bg-emerald-950/40 p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
                  <div>
                    <div className="text-sm font-extrabold text-emerald-300">
                      أهلاً فيك! لقينا اسمك (@{searchResult.cleanHandle}) بقائمة معلّقين @{cleanIg}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-300">
                      اختار محافظتك وبيتك بينبنى فوراً بدون تسجيل دخول، وبينزّل +3 جنود لمحافظتك بالمعركة!
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="اختار محافظتك"
                    value={quickGovId}
                    onChange={(e) => setQuickGovId(e.target.value as GovernorateId)}
                    className="min-h-[40px] flex-1 rounded-xl border border-white/15 bg-[#121923] px-3 text-xs font-bold text-white focus:border-emerald-400 focus:outline-none"
                  >
                    {GOVERNORATES.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    disabled={claiming}
                    onClick={() => void handleInstantClaim()}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-lg hover:bg-emerald-400 disabled:opacity-50"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>{claiming ? 'عم نبني بيتك...' : 'ابني بيتي تلقائياً هلق'}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenBuildHouse(searchResult.cleanHandle)}
                  className="text-[11px] font-semibold text-amber-300 underline underline-offset-4 hover:text-amber-200"
                >
                  أو خصّص الحي ولون البيت والطوابق (1–4) بنفسك
                </button>

                {claimError && (
                  <div className="rounded-lg border border-rose-500/40 bg-rose-950/60 p-2 text-xs text-rose-200">
                    {claimError}
                  </div>
                )}
              </div>
            )}

            {/* List of Houses / Results */}
            {displayedHouses.length === 0 && !searching && !searchResult?.inFollowerSheet ? (
              <div className="rounded-xl border border-white/10 bg-[#18212e] p-5 text-center">
                <Home className="mx-auto h-8 w-8 text-amber-400/70" />
                <p className="mt-2 text-sm font-bold text-white">
                  {queryText.trim()
                    ? 'لسا ما لقينا بيت بهاليوزر على الخريطة'
                    : 'البيوت عم تتجمّع — كون من أوائل جيران الحارة!'}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  علّق على أي ريل بحساب <span dir="ltr" className="font-bold text-amber-300">@{cleanIg}</span> وارجع اكتب يوزرك هون، بيتك بينبنى تلقائياً!
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  <a
                    href={igUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-rose-500 px-3.5 py-2 text-xs font-bold text-white"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>علّق على @{cleanIg}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playUiClick();
                      onOpenBuildHouse(queryText.trim().replace(/^@+/, ''));
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/25"
                  >
                    <Home className="h-3.5 w-3.5" />
                    <span>ابني بيتك بإيدك</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {displayedHouses.map((house, idx) => {
                  const gov = getGovernorateById(house.governorateId);
                  const hood = getNeighborhoodById(house.governorateId, house.neighborhoodId);
                  return (
                    <div
                      key={house.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#18212e] p-3 hover:border-amber-400/40"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10 text-xs font-bold text-slate-300 tabular-nums">
                          {idx + 1}
                        </span>
                        <div>
                          <div className="font-display text-sm font-bold text-white" dir="ltr">
                            {house.instagramHandle}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {gov.name} · حي {hood.name} · {house.floors} طوابق
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playWhoosh();
                          onFlyToHouse(house);
                        }}
                        className="flex min-h-[34px] items-center gap-1 rounded-lg bg-amber-500/15 border border-amber-400/40 px-3 py-1 text-xs font-bold text-amber-300 hover:bg-amber-500 hover:text-slate-950"
                      >
                        <Navigation className="h-3.5 w-3.5" />
                        <span>طير ع البيت</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: Governorates Ranking */}
        {tab === 'governorates' && (
          <div className="mt-4 space-y-2">
            {battleStandings.map((row, idx) => (
              <div
                key={row.govId}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#18212e] p-3"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs font-extrabold ${
                      idx === 0 && row.totalScore > 0
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <div>
                    <div className="text-sm font-bold text-white">{row.name}</div>
                    <div className="text-[11px] text-slate-400 tabular-nums">
                      {row.housesCount} بيت · {row.rallySoldiers} جندي بالمعركة
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playWhoosh();
                    onEnterGovernorate(row.govId);
                  }}
                  className="rounded-lg border border-white/15 bg-[#121923] px-3 py-1.5 text-xs font-bold text-amber-300 hover:border-amber-400"
                >
                  فوت ع المحافظة
                </button>
              </div>
            ))}
          </div>
        )}

        {/* TAB 3: How To Get Your House in Syrian Dialect */}
        {tab === 'howto' && (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-100">
              وين ما كنت بسوريا أو بالغربة.. بيتك وحارتك ناطرينك بسوريتنا 3D! والموضوع مجاني 100% وبدون تسجيل دخول!
            </div>

            <div className="space-y-2.5">
              {[
                {
                  n: '1',
                  title: `تابع وعلّق على أي ريل بحساب @${cleanIg}`,
                  desc: 'اكتب اسم محافظتك بالتعليق — اسمك بينضاف تلقائياً بقائمة المعلّقين وبينزّل جنود لمحافظتك بالمعركة!',
                },
                {
                  n: '2',
                  title: 'افتح «دوّر ع بيتك» واكتب يوزرك',
                  desc: 'بمجرد ما تكتب يوزرك بإنستغرام بدون تسجيل Google، منلاقي اسمك ومنبني بيتك فوراً بالمحافظة اللي بتحبها.',
                },
                {
                  n: '3',
                  title: 'سلّم ع الجيران وشارك رابط بيتك',
                  desc: 'انسخ رابط بيتك المباشر وابعتو لرفقاتك بالواتساب والستوري، وفيك تحمي بيتك لاحقاً بحساب Google بأي وقت.',
                },
              ].map((step) => (
                <div
                  key={step.n}
                  className="flex items-start gap-3 rounded-xl border border-white/10 bg-[#18212e] p-3.5"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-500 text-xs font-extrabold text-slate-950">
                    {step.n}
                  </span>
                  <div>
                    <div className="text-sm font-bold text-white">{step.title}</div>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{step.desc}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <a
                href={igUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-rose-500 px-4 py-2 text-xs font-bold text-white"
              >
                <ExternalLink className="h-4 w-4" />
                <span>افتح حساب @{cleanIg}</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  onOpenBuildHouse();
                }}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
              >
                <Home className="h-4 w-4" />
                <span>ابني بيتي هلق</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
