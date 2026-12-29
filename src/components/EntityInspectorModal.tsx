import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Check,
  DoorOpen,
  ExternalLink,
  Eye,
  Hand,
  MessageCircle,
  Share2,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  CATEGORY_LABELS,
  getGovernorateById,
  getNeighborhoodById,
  HOUSE_STYLE_LABELS,
  type AdStatsRecord,
  type AdTrackMetric,
  type BusinessRecord,
  type GovernorateId,
  type HouseRecord,
} from '../data/syriaData';
import {
  getHouseClaimToken,
  isAdminUser,
  protectHouseWithGoogle,
  subscribeHouseSalams,
  subscribeSingleAdStat,
  toggleHouseSalam,
  type HouseSalamSummary,
} from '../services/firebase';
import { soundEngine } from '../utils/soundEffects';

interface EntityInspectorModalProps {
  selected:
    | { kind: 'house'; data: HouseRecord }
    | { kind: 'business'; data: BusinessRecord }
    | null;
  user: User | null;
  onClose: () => void;
  onEnterInterior: (kind: 'house' | 'business', id: string) => void;
  onDeleteEntity: (kind: 'house' | 'business', id: string) => Promise<void>;
  onHouseProtected?: (houseId: string, ownerUid: string) => void;
  onTrackBusinessAction?: (businessId: string, metric: AdTrackMetric) => void;
  onShareEntity?: (
    kind: 'house' | 'business',
    govId: GovernorateId,
    neighborhoodId: string,
    id: string,
    title: string,
  ) => Promise<void>;
}

export const EntityInspectorModal: React.FC<EntityInspectorModalProps> = ({
  selected,
  user,
  onClose,
  onEnterInterior,
  onDeleteEntity,
  onHouseProtected,
  onTrackBusinessAction,
  onShareEntity,
}) => {
  const [busy, setBusy] = useState(false);
  const [adStat, setAdStat] = useState<AdStatsRecord | null>(null);
  const [salamSummary, setSalamSummary] = useState<HouseSalamSummary>({ count: 0, hasSaidSalam: false });
  const [salamBusy, setSalamBusy] = useState(false);
  const [salamError, setSalamError] = useState<string | null>(null);
  const [protectBusy, setProtectBusy] = useState(false);
  const [protectMsg, setProtectMsg] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const selectedBizId = selected?.kind === 'business' ? selected.data.id : null;
  const selectedHouseId = selected?.kind === 'house' ? selected.data.id : null;

  useEffect(() => {
    setCopiedLink(false);
    setSalamError(null);
    setProtectMsg(null);
  }, [selectedBizId, selectedHouseId]);

  useEffect(() => {
    if (!selectedBizId) {
      setAdStat(null);
      return;
    }
    const unsub = subscribeSingleAdStat(selectedBizId, setAdStat);
    return () => unsub();
  }, [selectedBizId]);

  useEffect(() => {
    if (!selectedHouseId) {
      setSalamSummary({ count: 0, hasSaidSalam: false });
      return;
    }
    const unsub = subscribeHouseSalams(selectedHouseId, user?.uid ?? null, setSalamSummary);
    return () => unsub();
  }, [selectedHouseId, user?.uid]);

  if (!selected) return null;

  const isAdmin = isAdminUser(user);
  const canDelete = !selected.data.isSeed && isAdmin;

  const gov = getGovernorateById(selected.data.governorateId);
  const hood = getNeighborhoodById(selected.data.governorateId, selected.data.neighborhoodId);

  const handleInstagramUrl = (handle: string) => {
    const clean = handle.replace(/^@/, '').trim();
    return `https://www.instagram.com/${encodeURIComponent(clean)}/`;
  };

  const handleWhatsappUrl = (phone: string) => {
    const digits = phone.replace(/[^\d]/g, '');
    return `https://wa.me/${digits}`;
  };

  const triggerShare = async (title: string) => {
    soundEngine.playUiClick();
    if (onShareEntity) {
      await onShareEntity(
        selected.kind,
        selected.data.governorateId,
        selected.data.neighborhoodId,
        selected.data.id,
        title,
      );
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2600);
    }
  };

  if (selected.kind === 'house') {
    const house = selected.data;
    const isUnclaimedHouse =
      house.ownerUid.startsWith('handle_') && Boolean(getHouseClaimToken(house.id));

    const handleProtect = async () => {
      if (protectBusy) return;
      setProtectBusy(true);
      setProtectMsg(null);
      setSalamError(null);
      try {
        const res = await protectHouseWithGoogle(house.id);
        soundEngine.playSuccessChime();
        setProtectMsg('تم قفل وحماية البيت بحساب Google بنجاح! 🔐');
        onHouseProtected?.(house.id, res.ownerUid);
      } catch (err) {
        setSalamError(err instanceof Error ? err.message : 'تعذّر قفل حماية البيت هلق.');
      } finally {
        setProtectBusy(false);
      }
    };

    const handleToggleSalam = async () => {
      if (salamBusy) return;
      setSalamBusy(true);
      setSalamError(null);
      try {
        const res = await toggleHouseSalam(house.id);
        soundEngine.playSuccessChime();
        setSalamSummary((prev) => ({
          count: Math.max(0, prev.count + (res.saidSalam ? (prev.hasSaidSalam ? 0 : 1) : prev.hasSaidSalam ? -1 : 0)),
          hasSaidSalam: res.saidSalam,
        }));
      } catch (err) {
        setSalamError(
          err instanceof Error && !err.message.startsWith('{')
            ? err.message
            : 'لتسلّم ع الجار، سجّل دخول سريع بحساب Google وجرّب مرة تانية.',
        );
      } finally {
        setSalamBusy(false);
      }
    };

    return (
      <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" dir="rtl">
        <div className="relative max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-white/15 bg-[#121923] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-[#f5f2eb] shadow-2xl sm:rounded-2xl sm:p-6">
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="absolute left-4 top-4 flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-[#1a2330] text-slate-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="text-xs font-medium text-amber-400">
            بيت جارنا · {gov.name} · حي {hood.name}
          </div>
          <h3 className="mt-1 font-display text-2xl font-bold text-white" dir="ltr">
            {house.instagramHandle}
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            {HOUSE_STYLE_LABELS[house.style]} · {house.floors} {house.floors === 1 ? 'طابق' : 'طوابق'}
          </p>

          {house.welcomeNote && (
            <div className="mt-4 rounded-xl border border-white/10 bg-[#1a2330] p-3.5 text-sm leading-relaxed text-slate-200">
              {house.welcomeNote}
            </div>
          )}

          {/* Neighbor Greeting ("Say Salam") & Share Row */}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={salamBusy}
              onClick={() => void handleToggleSalam()}
              className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors disabled:opacity-50 ${
                salamSummary.hasSaidSalam
                  ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                  : 'border-amber-400/35 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20'
              }`}
            >
              <Hand className="h-4 w-4 shrink-0" />
              <span>{salamSummary.hasSaidSalam ? 'سلّمت عليه' : 'سلّم ع الجار'}</span>
              <span className="rounded-md bg-black/30 px-1.5 py-0.5 text-[11px] tabular-nums">
                {salamSummary.count}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void triggerShare(`بيت ${house.instagramHandle} في ${gov.name}`)}
              className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#1a2330] px-3 py-2 text-xs font-semibold text-white hover:border-amber-400/50 transition-colors"
            >
              {copiedLink ? <Check className="h-4 w-4 text-emerald-400" /> : <Share2 className="h-4 w-4 text-amber-300" />}
              <span>{copiedLink ? 'انتسخ الرابط!' : 'شارك رابط البيت'}</span>
            </button>
          </div>

          {protectMsg && (
            <div className="mt-2 rounded-lg border border-emerald-500/40 bg-emerald-950/50 p-2 text-[11px] font-bold text-emerald-200">
              {protectMsg}
            </div>
          )}

          {salamError && (
            <div className="mt-2 rounded-lg border border-rose-500/40 bg-rose-950/50 p-2 text-[11px] text-rose-200">
              {salamError}
            </div>
          )}

          <div className="mt-4 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => {
                onEnterInterior('house', house.id);
                onClose();
              }}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400 transition-colors"
            >
              <DoorOpen className="h-4 w-4" />
              فوت ع البيت (تجول من جوا 3D)
            </button>

            <a
              href={handleInstagramUrl(house.instagramHandle)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#1a2330] py-2.5 text-xs font-semibold text-white hover:border-amber-400/50 transition-colors"
            >
              <ExternalLink className="h-4 w-4" />
              افتح حساب إنستغرام
            </a>

            {isUnclaimedHouse && (
              <button
                type="button"
                disabled={protectBusy}
                onClick={() => void handleProtect()}
                className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/10 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>{protectBusy ? 'عم نقفل حماية البيت...' : 'هاد بيتك؟ احميه بحساب Google (اختياري)'}</span>
              </button>
            )}
          </div>

          {canDelete && (
            <div className="mt-4 flex justify-end border-t border-white/10 pt-3">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onDeleteEntity('house', house.id);
                    onClose();
                  } finally {
                    setBusy(false);
                  }
                }}
                className="flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-950/40 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-900/50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                حذف البيت
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  const biz = selected.data;
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" dir="rtl">
      <div className="custom-scroll relative max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-amber-500/30 bg-[#121923] pb-[max(1.25rem,env(safe-area-inset-bottom))] text-[#f5f2eb] shadow-2xl sm:rounded-2xl sm:pb-0">
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق"
          className="absolute left-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#121923]/90 text-slate-200 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        {biz.photoDataUrl ? (
          <div className="relative h-44 w-full overflow-hidden bg-[#1a2330] sm:h-48">
            <img
              src={biz.photoDataUrl}
              alt={biz.name}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#121923] via-transparent to-transparent" />
          </div>
        ) : (
          <div
            className="h-20 w-full"
            style={{ background: `linear-gradient(135deg, ${biz.accentColor}44, #121923)` }}
          />
        )}

        <div className="p-5 pt-3 sm:p-6">
          <div className="flex items-center gap-3.5">
            {biz.logoDataUrl ? (
              <img
                src={biz.logoDataUrl}
                alt={`شعار ${biz.name}`}
                referrerPolicy="no-referrer"
                className="h-14 w-14 shrink-0 rounded-xl border border-white/15 object-cover"
              />
            ) : (
              <div
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl font-display text-xl font-bold text-slate-950"
                style={{ backgroundColor: biz.accentColor }}
              >
                {biz.name.slice(0, 2)}
              </div>
            )}
            <div>
              <div className="text-xs font-medium text-amber-400">
                {CATEGORY_LABELS[biz.category]} · {gov.name} · حي {hood.name} · إعلان تجاري ممول
              </div>
              <h3 className="mt-0.5 font-display text-xl font-bold text-white sm:text-2xl">{biz.name}</h3>
            </div>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-slate-300">{biz.description}</p>

          {isAdmin && adStat && (
            <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-white/10 bg-[#17202c] p-2.5 text-center">
              <div>
                <div className="flex items-center justify-center gap-1 text-[10px] text-slate-400">
                  <Eye className="h-3 w-3 text-amber-400" />
                  المشاهدات
                </div>
                <div className="mt-0.5 text-sm font-bold text-white tabular-nums">{adStat.viewsCount}</div>
              </div>
              <div>
                <div className="flex items-center justify-center gap-1 text-[10px] text-slate-400">
                  <DoorOpen className="h-3 w-3 text-sky-400" />
                  دخول المتجر
                </div>
                <div className="mt-0.5 text-sm font-bold text-white tabular-nums">{adStat.entriesCount}</div>
              </div>
              <div>
                <div className="flex items-center justify-center gap-1 text-[10px] text-slate-400">
                  <BarChart3 className="h-3 w-3 text-emerald-400" />
                  نقرات التواصل
                </div>
                <div className="mt-0.5 text-sm font-bold text-white tabular-nums">
                  {adStat.whatsappClicks + adStat.instagramClicks}
                </div>
              </div>
            </div>
          )}

          <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <a
              href={handleWhatsappUrl(biz.whatsapp)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onTrackBusinessAction?.(biz.id, 'whatsapp')}
              className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white hover:bg-emerald-500 transition-colors"
            >
              <MessageCircle className="h-4 w-4" />
              تواصل واتساب
            </a>

            <a
              href={handleInstagramUrl(biz.instagramHandle)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onTrackBusinessAction?.(biz.id, 'instagram')}
              className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#1a2330] py-3 text-sm font-semibold text-white hover:border-amber-400/50 transition-colors"
            >
              <ExternalLink className="h-4 w-4" />
              حساب إنستغرام
            </a>
          </div>

          <button
            type="button"
            onClick={() => {
              onEnterInterior('business', biz.id);
              onClose();
            }}
            className="mt-2.5 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400 transition-colors"
          >
            <DoorOpen className="h-4 w-4" />
            ادخل {CATEGORY_LABELS[biz.category]} (تجول بالداخل 3D)
          </button>

          <button
            type="button"
            onClick={() => void triggerShare(`${biz.name} في ${gov.name}`)}
            className="mt-2.5 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#1a2330] py-2.5 text-xs font-semibold text-slate-200 hover:border-amber-400/50 hover:text-white transition-colors"
          >
            {copiedLink ? <Check className="h-4 w-4 text-emerald-400" /> : <Share2 className="h-4 w-4 text-amber-300" />}
            <span>{copiedLink ? 'تم نسخ رابط المحل!' : 'شارك رابط المحل المباشر'}</span>
          </button>

          {canDelete && (
            <div className="mt-4 flex justify-end border-t border-white/10 pt-3">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onDeleteEntity('business', biz.id);
                    onClose();
                  } finally {
                    setBusy(false);
                  }
                }}
                className="flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-950/40 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-900/50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                إزالة الإعلان
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
