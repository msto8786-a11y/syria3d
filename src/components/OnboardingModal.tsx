import React, { useEffect, useState } from 'react';
import {
  Home,
  CheckCircle2,
  X,
  Footprints,
  ExternalLink,
  AlertCircle,
  Loader2,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import {
  GOVERNORATES,
  HOUSE_STYLE_LABELS,
  type GovernorateId,
  type HouseStyle,
} from '../data/syriaData';

interface OnboardingModalProps {
  isOpen: boolean;
  initialGovId: GovernorateId;
  initialNeighborhoodId: string;
  initialHandle?: string;
  officialInstagram?: string;
  onClose: () => void;
  onSubmitHouse: (data: {
    instagramHandle: string;
    governorateId: GovernorateId;
    neighborhoodId: string;
    style: HouseStyle;
    accentColor: string;
    floors: number;
    welcomeNote?: string;
  }) => Promise<void>;
}

const ACCENT_SWATCHES = ['#e2a84b', '#d97b43', '#38bdf8', '#4ade80', '#f43f5e', '#a78bfa'];

type VerificationStatus = 'idle' | 'checking' | 'verified' | 'not_found' | 'error';

interface VerifyApiResponse {
  found: boolean;
  count: number;
  username?: string;
  error?: string;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  isOpen,
  initialGovId,
  initialNeighborhoodId,
  initialHandle = '',
  officialInstagram = '@Syria3d.sy',
  onClose,
  onSubmitHouse,
}) => {
  const [govId, setGovId] = useState<GovernorateId>(initialGovId);
  const activeGov = GOVERNORATES.find((g) => g.id === govId) ?? GOVERNORATES[0];
  const [neighborhoodId, setNeighborhoodId] = useState<string>(initialNeighborhoodId);
  const [instagramHandle, setInstagramHandle] = useState(initialHandle);
  const [style, setStyle] = useState<HouseStyle>('damascene');
  const [accentColor, setAccentColor] = useState('#e2a84b');
  const [floors, setFloors] = useState(2);
  const [welcomeNote, setWelcomeNote] = useState('');
  const [verifyStatus, setVerifyStatus] = useState<VerificationStatus>('idle');
  const [verifiedHandle, setVerifiedHandle] = useState<string | null>(null);
  const [matchCount, setMatchCount] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setGovId(initialGovId);
      const gov = GOVERNORATES.find((g) => g.id === initialGovId) ?? GOVERNORATES[0];
      setNeighborhoodId(
        gov.neighborhoods.some((n) => n.id === initialNeighborhoodId)
          ? initialNeighborhoodId
          : gov.neighborhoods[0].id,
      );
      if (initialHandle) {
        setInstagramHandle(initialHandle);
      }
      setVerifyStatus('idle');
      setVerifiedHandle(null);
      setMatchCount(0);
      setErrorMsg(null);
    }
  }, [isOpen, initialGovId, initialNeighborhoodId, initialHandle]);

  if (!isOpen) return null;

  const cleanOfficialIg = officialInstagram.replace(/^@/, '').trim() || 'Syria3d.sy';
  const officialIgUrl = `https://www.instagram.com/${encodeURIComponent(cleanOfficialIg)}/`;

  const normalizedInput = instagramHandle.trim().replace(/^@+/, '').toLowerCase();
  const isCurrentHandleVerified =
    verifyStatus === 'verified' && Boolean(verifiedHandle) && verifiedHandle === normalizedInput;

  const handleGovChange = (newGovId: GovernorateId) => {
    setGovId(newGovId);
    const found = GOVERNORATES.find((g) => g.id === newGovId);
    if (found) setNeighborhoodId(found.neighborhoods[0].id);
  };

  const verifyUsernameWithSheet = async (): Promise<boolean> => {
    const clean = instagramHandle.trim().replace(/^@+/, '');
    if (clean.length < 2) {
      setErrorMsg('اكتب يوزرك بإنستغرام أول شي.');
      return false;
    }

    setErrorMsg(null);
    setVerifyStatus('checking');
    try {
      const res = await fetch('/api/verify-follower', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: clean }),
      });
      const data = (await res.json()) as VerifyApiResponse;

      if (!res.ok) {
        setVerifyStatus('error');
        setErrorMsg(data.error || 'ما قدرنا نتحقق من الحساب هلق.');
        return false;
      }

      if (data.found) {
        setVerifyStatus('verified');
        setVerifiedHandle(clean.toLowerCase());
        setMatchCount(Number(data.count || 1));
        return true;
      }

      setVerifyStatus('not_found');
      setVerifiedHandle(null);
      setMatchCount(0);
      return false;
    } catch {
      setVerifyStatus('error');
      setErrorMsg('في مشكلة بالاتصال بقائمة التحقق هلق، جرّب مرة تانية.');
      return false;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (instagramHandle.trim().replace(/^@+/, '').length < 2) {
      setErrorMsg('اكتب يوزرك بإنستغرام أول شي.');
      return;
    }

    if (!isCurrentHandleVerified) {
      const verified = await verifyUsernameWithSheet();
      if (!verified) {
        return;
      }
    }

    setSubmitting(true);
    try {
      await onSubmitHouse({
        instagramHandle: instagramHandle.trim(),
        governorateId: govId,
        neighborhoodId,
        style,
        accentColor,
        floors,
        welcomeNote: welcomeNote.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ما قدرنا نبني البيت هلق، جرّب مرة تانية.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayHandle = instagramHandle.trim()
    ? instagramHandle.trim().startsWith('@')
      ? instagramHandle.trim()
      : `@${instagramHandle.trim()}`
    : '@username';

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 sm:items-center sm:p-4" dir="rtl">
      <div className="custom-scroll relative max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-amber-500/25 bg-[#121923] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-[#f5f2eb] shadow-2xl sm:rounded-2xl sm:p-6">
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق"
          className="absolute left-4 top-4 flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-[#1a2330] text-slate-300 hover:text-white transition-colors"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-3 pl-10">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
            <Home className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-white sm:text-xl">
              ابني بيتك بمحافظة {activeGov.name} 🏠
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              اختار الحي واكتب يوزرك بإنستغرام فقط — بدون تسجيل دخول Google، وبيتك بينبنى فوراً!
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">المحافظة</label>
              <select
                value={govId}
                onChange={(e) => handleGovChange(e.target.value as GovernorateId)}
                className="min-h-[44px] w-full rounded-lg border border-white/15 bg-[#1a2330] px-3 py-2.5 text-base text-white focus:border-amber-400 focus:outline-none sm:text-sm"
              >
                {GOVERNORATES.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">الحي</label>
              <select
                value={neighborhoodId}
                onChange={(e) => setNeighborhoodId(e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-white/15 bg-[#1a2330] px-3 py-2.5 text-base text-white focus:border-amber-400 focus:outline-none sm:text-sm"
              >
                {activeGov.neighborhoods.map((n) => (
                  <option key={n.id} value={n.id}>
                    حي {n.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-300">اسم حسابك على إنستغرام</label>
            <input
              type="text"
              dir="ltr"
              placeholder="@username"
              value={instagramHandle}
              onChange={(e) => {
                setInstagramHandle(e.target.value);
                setVerifyStatus('idle');
                setVerifiedHandle(null);
                setErrorMsg(null);
              }}
              maxLength={60}
              className="min-h-[44px] w-full rounded-lg border border-white/15 bg-[#1a2330] px-3 py-2.5 text-left text-base text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none sm:text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">طراز البيت المعماري</label>
              <select
                value={style}
                onChange={(e) => setStyle(e.target.value as HouseStyle)}
                className="min-h-[44px] w-full rounded-lg border border-white/15 bg-[#1a2330] px-3 py-2.5 text-base text-white focus:border-amber-400 focus:outline-none sm:text-sm"
              >
                {(Object.keys(HOUSE_STYLE_LABELS) as HouseStyle[]).map((s) => (
                  <option key={s} value={s}>
                    {HOUSE_STYLE_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">عدد الطوابق</label>
              <div className="grid grid-cols-3 gap-2">
                {[1, 2, 3].map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFloors(f)}
                    className={`min-h-[44px] rounded-lg border py-2 text-xs font-semibold transition-colors ${
                      floors === f
                        ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                        : 'border-white/10 bg-[#1a2330] text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {f} {f === 1 ? 'طابق' : 'طوابق'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-300">لون الواجهة والزخرفة</label>
            <div className="flex flex-wrap items-center gap-2.5">
              {ACCENT_SWATCHES.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setAccentColor(color)}
                  aria-label={`اختيار لون ${color}`}
                  className={`h-9 w-9 rounded-lg border-2 transition-transform ${
                    accentColor === color ? 'scale-110 border-white' : 'border-transparent opacity-80 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: color }}
                />
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-300">رسالة ترحيبية على لوحة بيتك (اختياري)</label>
            <input
              type="text"
              placeholder="مثال: أهلاً بكم في بيتي!"
              value={welcomeNote}
              onChange={(e) => setWelcomeNote(e.target.value)}
              maxLength={200}
              className="min-h-[44px] w-full rounded-lg border border-white/15 bg-[#1a2330] px-3 py-2.5 text-base text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none sm:text-sm"
            />
          </div>

          {/* Live Google Sheet Follower & Reels Verification */}
          <div className="space-y-2.5 rounded-xl border border-white/10 bg-[#1a2330]/75 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>التحقق من المتابعة والتعليق على الريلز</span>
              </div>

              <button
                type="button"
                disabled={verifyStatus === 'checking' || submitting}
                onClick={() => void verifyUsernameWithSheet()}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
              >
                {verifyStatus === 'checking' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                <span>{verifyStatus === 'checking' ? 'جاري الفحص...' : 'فحص حسابي الآن'}</span>
              </button>
            </div>

            {verifyStatus === 'idle' && (
              <p className="text-xs leading-relaxed text-slate-300">
                يتم التحقق تلقائياً من وجود اسم حسابك في قاعدة بيانات المتابعين والمعلّقين على الريلز لحساب{' '}
                <span className="font-semibold text-amber-300" dir="ltr">
                  {officialInstagram}
                </span>
                .
              </p>
            )}

            {isCurrentHandleVerified && (
              <div className="flex items-start gap-2 rounded-lg border border-emerald-400/40 bg-emerald-950/35 p-3 text-xs leading-relaxed text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <div>
                  <span className="font-bold">تم التحقق بنجاح!</span> حسابك ({displayHandle}) معتمد في قائمة المتابعين
                  والمعلّقين
                  {matchCount > 0 ? ` (${matchCount} مشاركة مسجلة)` : ''}. يمكنك الآن بناء بيتك فوراً.
                </div>
              </div>
            )}

            {verifyStatus === 'not_found' && (
              <div className="space-y-2.5 rounded-lg border border-amber-400/45 bg-amber-950/40 p-3 text-xs leading-relaxed text-amber-100">
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <span>
                    لم نعثر على الحساب (<span dir="ltr" className="font-bold text-white">{displayHandle}</span>) في قائمة
                    المتابعين والمعلّقين بعد. تابع حسابنا وعلّق على آخر ريلز ليُضاف اسمك تلقائياً، ثم اضغط «فحص حسابي
                    الآن».
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={officialIgUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    فتح حسابنا ({officialInstagram}) للمتابعة والتعليق
                  </a>
                </div>
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          <div className="flex flex-col-reverse gap-2.5 pt-1 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              onClick={onClose}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#1a2330] px-4 py-2.5 text-xs font-semibold text-slate-300 hover:text-white transition-colors whitespace-nowrap"
            >
              <Footprints className="h-4 w-4" />
              تجول في الحي فقط
            </button>

            <button
              type="submit"
              disabled={submitting || verifyStatus === 'checking'}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {verifyStatus === 'checking' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              {verifyStatus === 'checking'
                ? 'جاري التحقق من الحساب...'
                : submitting
                  ? 'جاري بناء البيت...'
                  : isCurrentHandleVerified
                    ? 'بناء بيتي الآن'
                    : 'تحقق وبناء بيتي'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
