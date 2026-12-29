import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Building2,
  Check,
  Clapperboard,
  Copy,
  DoorOpen,
  Edit3,
  Eye,
  Globe,
  Home,
  LogIn,
  LogOut,
  MapPin,
  MessageCircle,
  Plus,
  Receipt,
  RotateCcw,
  Send,
  ShieldCheck,
  Swords,
  Trash2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  CATEGORY_LABELS,
  getGovernorateById,
  GOVERNORATES,
  HOUSE_STYLE_LABELS,
  type AdStatsRecord,
  type BusinessCategory,
  type BusinessOrderRecord,
  type BusinessRecord,
  type GovernorateId,
  type HouseRecord,
  type HouseStyle,
  type SiteConfig,
  type TimeOfDay,
} from '../data/syriaData';
import {
  ADMIN_EMAIL,
  compressImageToDataUrl,
  isAdminUser,
  signInWithGoogleAdmin,
  signOutUser,
  syncCommentsBatchAdmin,
} from '../services/firebase';
import { soundEngine } from '../utils/soundEffects';

interface AdminDashboardModalProps {
  isOpen: boolean;
  embedded?: boolean;
  adminUsername?: string | null;
  onAdminLogout?: () => void;
  user: User | null;
  siteConfig: SiteConfig;
  houses: HouseRecord[];
  businesses: BusinessRecord[];
  orders: BusinessOrderRecord[];
  adStats: Record<string, AdStatsRecord>;
  onClose: () => void;
  onStartReelsMode?: () => void;
  onSaveSiteConfig: (config: SiteConfig) => Promise<void>;
  onOpenAddBusiness: () => void;
  onUpdateHouse: (
    id: string,
    updates: {
      instagramHandle: string;
      governorateId: GovernorateId;
      neighborhoodId: string;
      style: HouseStyle;
      accentColor: string;
      floors: number;
      welcomeNote?: string;
    },
  ) => Promise<void>;
  onUpdateBusiness: (
    id: string,
    updates: {
      name: string;
      category: BusinessCategory;
      governorateId: GovernorateId;
      neighborhoodId: string;
      instagramHandle: string;
      whatsapp: string;
      description: string;
      accentColor: string;
      logoDataUrl?: string;
      photoDataUrl?: string;
      planAmountUsd?: number;
    },
  ) => Promise<void>;
  onDeleteEntity: (kind: 'house' | 'business', id: string, isSeed?: boolean) => Promise<void>;
  onResetAdStats: (businessId: string) => Promise<void>;
  onJumpToEntity: (kind: 'house' | 'business', govId: GovernorateId, neighborhoodId: string, id: string) => void;
}

type AdminTab = 'analytics' | 'businesses' | 'houses' | 'site' | 'locations' | 'orders';

export const AdminDashboardModal: React.FC<AdminDashboardModalProps> = ({
  isOpen,
  embedded = false,
  adminUsername,
  onAdminLogout,
  user,
  siteConfig,
  houses,
  businesses,
  orders,
  adStats,
  onClose,
  onStartReelsMode,
  onSaveSiteConfig,
  onOpenAddBusiness,
  onUpdateHouse,
  onUpdateBusiness,
  onDeleteEntity,
  onResetAdStats,
  onJumpToEntity,
}) => {
  const [tab, setTab] = useState<AdminTab>('analytics');
  const [draftConfig, setDraftConfig] = useState<SiteConfig>(siteConfig);
  const [savingConfig, setSavingConfig] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [editingBiz, setEditingBiz] = useState<BusinessRecord | null>(null);
  const [editingHouse, setEditingHouse] = useState<HouseRecord | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [houseSearch, setHouseSearch] = useState('');
  const [housesLimit, setHousesLimit] = useState(40);

  const [analyticsGovFilter, setAnalyticsGovFilter] = useState<'all' | GovernorateId>('all');
  const [analyticsSort, setAnalyticsSort] = useState<'views' | 'clicks' | 'entries'>('views');
  const [copiedBizId, setCopiedBizId] = useState<string | null>(null);
  const [sheetTestUser, setSheetTestUser] = useState('');
  const [sheetTestBusy, setSheetTestBusy] = useState(false);
  const [sheetTestResult, setSheetTestResult] = useState<{
    found?: boolean;
    count?: number;
    username?: string;
    error?: string;
  } | null>(null);
  const [batchText, setBatchText] = useState('');
  const [batchDefaultGov, setBatchDefaultGov] = useState<GovernorateId>('damascus');
  const [batchDropOnly, setBatchDropOnly] = useState(false);
  const [batchBusy, setBatchBusy] = useState(false);

  const handleBatchSyncComments = async () => {
    const lines = batchText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const govNameMap: Array<[string, GovernorateId]> = [
      ['ريف دمشق', 'rif-dimashq'],
      ['دمشق', 'damascus'],
      ['الشام', 'damascus'],
      ['حلب', 'aleppo'],
      ['حمص', 'homs'],
      ['حماة', 'hama'],
      ['حماه', 'hama'],
      ['ادلب', 'idlib'],
      ['إدلب', 'idlib'],
      ['اللاذقية', 'latakia'],
      ['لاذقية', 'latakia'],
      ['طرطوس', 'tartus'],
    ];

    const entries = lines.slice(0, 50).map((line) => {
      const handleMatch = line.match(/@?([a-zA-Z0-9._]{2,40})/);
      const handle = handleMatch ? handleMatch[1] : '';
      let detectedGov: GovernorateId = batchDefaultGov;
      for (const [kw, gId] of govNameMap) {
        if (line.includes(kw)) {
          detectedGov = gId;
          break;
        }
      }
      return { handle, governorateId: detectedGov };
    }).filter((e) => e.handle.length >= 2);

    if (entries.length === 0) {
      setStatusMsg('لم يتم العثور على أسماء حسابات صالحة في النص.');
      return;
    }

    setBatchBusy(true);
    try {
      const res = await syncCommentsBatchAdmin(entries, batchDefaultGov, batchDropOnly);
      soundEngine.playSuccessChime();
      setBatchText('');
      setStatusMsg(
        `تمت المزامنة: بناء ${res.created} بيت جديد (تخطي ${res.skipped}) وإنزال +${res.soldiersAdded} جندي في معركة المحافظات!`,
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'تعذر مزامنة التعليقات.');
    } finally {
      setBatchBusy(false);
    }
  };

  const handleTestSheetUser = async () => {
    const clean = sheetTestUser.trim().replace(/^@+/, '');
    if (clean.length < 2) {
      setSheetTestResult({ error: 'أدخل اسم حساب إنستغرام للفحص.' });
      return;
    }
    setSheetTestBusy(true);
    setSheetTestResult(null);
    try {
      const res = await fetch('/api/verify-follower', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: clean }),
      });
      const data = (await res.json()) as {
        found?: boolean;
        count?: number;
        username?: string;
        error?: string;
      };
      setSheetTestResult(data);
    } catch {
      setSheetTestResult({ error: 'تعذر الاتصال بخادم التحقق.' });
    } finally {
      setSheetTestBusy(false);
    }
  };

  const analyticsRows = useMemo(() => {
    const filtered =
      analyticsGovFilter === 'all'
        ? businesses
        : businesses.filter((b) => b.governorateId === analyticsGovFilter);
    return filtered
      .map((biz) => {
        const st = adStats[biz.id] || {
          businessId: biz.id,
          viewsCount: 0,
          entriesCount: 0,
          whatsappClicks: 0,
          instagramClicks: 0,
        };
        const contactClicks = st.whatsappClicks + st.instagramClicks;
        const rate = st.viewsCount > 0 ? Math.min(100, Math.round(((contactClicks + st.entriesCount) / st.viewsCount) * 100)) : 0;
        return { biz, st, contactClicks, rate };
      })
      .sort((a, b) => {
        if (analyticsSort === 'clicks') return b.contactClicks - a.contactClicks || b.st.viewsCount - a.st.viewsCount;
        if (analyticsSort === 'entries') return b.st.entriesCount - a.st.entriesCount || b.st.viewsCount - a.st.viewsCount;
        return b.st.viewsCount - a.st.viewsCount || b.contactClicks - a.contactClicks;
      });
  }, [businesses, adStats, analyticsGovFilter, analyticsSort]);

  const totals = useMemo(() => {
    let totalViews = 0;
    let totalEntries = 0;
    let totalWa = 0;
    let totalIg = 0;
    analyticsRows.forEach(({ st }) => {
      totalViews += st.viewsCount;
      totalEntries += st.entriesCount;
      totalWa += st.whatsappClicks;
      totalIg += st.instagramClicks;
    });
    const totalClicks = totalWa + totalIg;
    const engagementRate = totalViews > 0 ? Math.min(100, Math.round(((totalClicks + totalEntries) / totalViews) * 100)) : 0;
    return { totalViews, totalEntries, totalClicks, totalWa, totalIg, engagementRate };
  }, [analyticsRows]);

  useEffect(() => {
    if (isOpen) {
      setDraftConfig(siteConfig);
      setStatusMsg(null);
      setEditingBiz(null);
      setEditingHouse(null);
      setCopiedBizId(null);
    }
  }, [isOpen, siteConfig]);

  if (!isOpen && !embedded) return null;

  const isFirebaseAdmin = isAdminUser(user);

  const handleLogin = async () => {
    setAuthBusy(true);
    setStatusMsg(null);
    try {
      await signInWithGoogleAdmin();
      soundEngine.playSuccessChime();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'تعذر تسجيل الدخول.');
    } finally {
      setAuthBusy(false);
    }
  };

  if (!isFirebaseAdmin && !embedded) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" dir="rtl">
        <div className="relative w-full max-w-md rounded-2xl border border-amber-500/30 bg-[#121923] p-6 text-[#f5f2eb] shadow-2xl">
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="absolute left-4 top-4 flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#1a2330] text-slate-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-white">لوحة تحكم الأدمن</h2>
              <p className="text-xs text-slate-400">إدارة المشاريع (25$) وتعديل كافة بيانات الموقع</p>
            </div>
          </div>

          {user && !isFirebaseAdmin ? (
            <div className="mt-5 space-y-3 rounded-xl border border-rose-500/30 bg-rose-950/40 p-4 text-xs text-rose-200">
              <div>الحساب المسجل ({user.email}) ليس حساب الإدارة المعتمد ({ADMIN_EMAIL}).</div>
              <button
                type="button"
                onClick={() => signOutUser()}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-white/10 py-2 font-semibold text-white hover:bg-white/20"
              >
                <LogOut className="h-4 w-4" />
                تسجيل الخروج والتبديل لحساب الأدمن
              </button>
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              <p className="text-xs leading-relaxed text-slate-300">
                سجّل الدخول بحساب الأدمن المعتمد لإضافة مشاريع الـ 25$ وتعديل معلومات الموقع والمحافظات والبيوت.
              </p>
              {statusMsg && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-950/50 p-2.5 text-xs text-rose-200">
                  {statusMsg}
                </div>
              )}
              <button
                type="button"
                disabled={authBusy}
                onClick={handleLogin}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                <LogIn className="h-4 w-4" />
                {authBusy ? 'جاري تسجيل الدخول...' : 'تسجيل دخول الأدمن عبر Google'}
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setStatusMsg(null);
    try {
      await onSaveSiteConfig(draftConfig);
      soundEngine.playSuccessChime();
      setStatusMsg('تم حفظ إعدادات الموقع ومعلوماته بنجاح.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'تعذر حفظ الإعدادات.');
    } finally {
      setSavingConfig(false);
    }
  };

  return (
    <div
      className={
        embedded
          ? 'flex h-[100dvh] max-h-[100dvh] w-full flex-col overflow-hidden bg-[#0b1220] p-2 text-[#f5f2eb] sm:p-4 md:p-6'
          : 'fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-0 sm:items-center sm:p-4'
      }
      dir="rtl"
    >
      <div
        className={
          embedded
            ? 'mx-auto flex h-full max-h-full min-h-0 w-full max-w-6xl flex-1 flex-col overflow-hidden rounded-2xl border border-amber-500/30 bg-[#121923] shadow-2xl'
            : 'flex h-[90dvh] max-h-[92dvh] min-h-0 w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl border border-amber-500/30 bg-[#121923] pb-[env(safe-area-inset-bottom)] text-[#f5f2eb] shadow-2xl sm:rounded-2xl sm:pb-0'
        }
      >
        {/* Header */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10 p-3.5 sm:gap-3 sm:px-6 sm:py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-white sm:text-lg">لوحة تحكم الأدمن الشاملة</h2>
              <div className="text-[11px] text-emerald-400" dir="ltr">
                {adminUsername ? `@${adminUsername}` : ''}
                {adminUsername && user?.email ? ' · ' : ''}
                {user?.email || ''}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onStartReelsMode && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  onStartReelsMode();
                }}
                className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-fuchsia-400/50 bg-fuchsia-500/20 px-3 py-1.5 text-xs font-bold text-fuchsia-200 hover:bg-fuchsia-500/30"
              >
                <Clapperboard className="h-4 w-4" />
                <span>وضع تصوير ريلز</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (!embedded) onClose();
                onOpenAddBusiness();
              }}
              className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
            >
              <Plus className="h-4 w-4" />
              إضافة محل تجاري
            </button>

            <button
              type="button"
              onClick={() => {
                if (onAdminLogout) {
                  onAdminLogout();
                } else {
                  void signOutUser();
                }
              }}
              title="تسجيل الخروج"
              className="flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-[#1a2330] px-3 text-xs text-slate-300 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              {embedded && <span className="hidden sm:inline">خروج</span>}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label={embedded ? 'العودة للخريطة' : 'إغلاق'}
              className="flex h-9 items-center justify-center gap-1 rounded-lg border border-white/10 bg-[#1a2330] px-2.5 text-xs text-slate-300 hover:text-white"
            >
              <X className="h-4 w-4" />
              {embedded && <span className="hidden sm:inline">الموقع</span>}
            </button>
          </div>
        </div>

        {/* Firestore Database Sync Banner when signed in via /admin username/password without Google Firebase session */}
        {embedded && !isFirebaseAdmin && (
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-amber-400/25 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200 sm:px-6">
            <span>
              {user
                ? `حساب Google الحالي (${user.email}) غير مطابق لحساب قاعدة البيانات (${ADMIN_EMAIL}).`
                : 'لتعديل البيانات وحفظ المشاريع في قاعدة البيانات السحابية، اربط جلسة Google الإدارية:'}
            </span>
            <div className="flex items-center gap-2">
              {user && (
                <button
                  type="button"
                  onClick={() => signOutUser()}
                  className="rounded-lg border border-white/15 bg-[#121923] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1b2432]"
                >
                  تبديل الحساب
                </button>
              )}
              <button
                type="button"
                disabled={authBusy}
                onClick={handleLogin}
                className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                <LogIn className="h-3.5 w-3.5" />
                {authBusy ? 'جاري الربط...' : 'تفعيل مزامنة قاعدة البيانات'}
              </button>
            </div>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="shrink-0 flex gap-1 overflow-x-auto border-b border-white/10 bg-[#0e141d] px-4 py-2 sm:px-6">
          {[
            { id: 'analytics', label: 'تحليلات الإعلانات', icon: BarChart3 },
            { id: 'businesses', label: `المشاريع التجارية (${businesses.length})`, icon: Building2 },
            { id: 'houses', label: `بيوت المتابعين (${houses.length})`, icon: Home },
            { id: 'site', label: 'إعدادات ومعلومات الموقع', icon: Globe },
            { id: 'locations', label: 'المحافظات والأحياء', icon: MapPin },
            { id: 'orders', label: `الفواتير (${orders.length})`, icon: Receipt },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id as AdminTab);
                  setStatusMsg(null);
                }}
                className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                  tab === item.id
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {statusMsg && (
          <div className="shrink-0 mx-4 mt-3 rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-300 sm:mx-6">
            {statusMsg}
          </div>
        )}

        {/* Content Body */}
        <div className="custom-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 pb-16">
          {/* TAB 0: AD ANALYTICS & REPORTS */}
          {tab === 'analytics' && (
            <div className="space-y-4">
              {/* Summary KPIs */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-white/10 bg-[#18212e] p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                    <Eye className="h-3.5 w-3.5 text-amber-400" />
                    إجمالي المشاهدات
                  </div>
                  <div className="mt-1 font-display text-xl font-extrabold text-white tabular-nums">
                    {totals.totalViews}
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#18212e] p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                    <DoorOpen className="h-3.5 w-3.5 text-sky-400" />
                    دخول المتاجر 3D
                  </div>
                  <div className="mt-1 font-display text-xl font-extrabold text-white tabular-nums">
                    {totals.totalEntries}
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#18212e] p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                    <MessageCircle className="h-3.5 w-3.5 text-emerald-400" />
                    نقرات التواصل
                  </div>
                  <div className="mt-1 font-display text-xl font-extrabold text-emerald-300 tabular-nums">
                    {totals.totalClicks}
                  </div>
                  <div className="text-[10px] text-slate-400 tabular-nums">
                    واتساب {totals.totalWa} · إنستغرام {totals.totalIg}
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#18212e] p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                    <BarChart3 className="h-3.5 w-3.5 text-amber-400" />
                    نسبة التفاعل
                  </div>
                  <div className="mt-1 font-display text-xl font-extrabold text-amber-300 tabular-nums">
                    {totals.engagementRate}%
                  </div>
                </div>
              </div>

              {/* Filter & Sort Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#18212e] p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="تصفية حسب المحافظة"
                    value={analyticsGovFilter}
                    onChange={(e) => setAnalyticsGovFilter(e.target.value as 'all' | GovernorateId)}
                    className="min-h-[36px] rounded-lg border border-white/15 bg-[#121923] px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="all">كل المحافظات ({businesses.length})</option>
                    {GOVERNORATES.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="ترتيب الإعلانات"
                    value={analyticsSort}
                    onChange={(e) => setAnalyticsSort(e.target.value as 'views' | 'clicks' | 'entries')}
                    className="min-h-[36px] rounded-lg border border-white/15 bg-[#121923] px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="views">الأكثر مشاهدة</option>
                    <option value="clicks">الأكثر تواصلاً (واتساب/إنستغرام)</option>
                    <option value="entries">الأكثر دخولاً بالـ 3D</option>
                  </select>
                </div>
                <div className="text-[11px] text-slate-400">
                  يمكنك نسخ التقرير أو إرساله مباشرة للتاجر على واتساب لإثبات نتائج الإعلان
                </div>
              </div>

              {/* Business Stats List */}
              <div className="space-y-3">
                {analyticsRows.map(({ biz, st, contactClicks, rate }) => {
                  const gov = getGovernorateById(biz.governorateId);
                  const hood = gov.neighborhoods.find((n) => n.id === biz.neighborhoodId);
                  const reportText = [
                    `تقرير أداء إعلانك في منصة ${siteConfig.siteTitle}`,
                    `المشروع: ${biz.name} (${CATEGORY_LABELS[biz.category]})`,
                    `الموقع: ${gov.name} - حي ${hood?.name || ''}`,
                    `• عدد مشاهدات بطاقة الإعلان: ${st.viewsCount}`,
                    `• عدد الزوار الذين دخلوا المتجر ثلاثي الأبعاد: ${st.entriesCount}`,
                    `• نقرات التواصل عبر واتساب: ${st.whatsappClicks}`,
                    `• نقرات زيارة حساب إنستغرام: ${st.instagramClicks}`,
                    `• نسبة التفاعل الإجمالية: ${rate}%`,
                  ].join('\n');
                  const waDigits = biz.whatsapp.replace(/[^\d]/g, '');
                  const waReportHref = `https://wa.me/${waDigits}?text=${encodeURIComponent(reportText)}`;

                  return (
                    <div
                      key={biz.id}
                      className="rounded-xl border border-white/10 bg-[#18212e] p-3.5 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="text-[11px] text-amber-400">
                            {CATEGORY_LABELS[biz.category]} · {gov.name} · حي {hood?.name || ''} ·{' '}
                            {biz.isSeed ? 'نموذج جاهز' : `باقة $${biz.planAmountUsd}`}
                          </div>
                          <div className="font-display text-sm font-bold text-white">{biz.name}</div>
                        </div>
                        <div className="rounded-lg bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-300 tabular-nums">
                          تفاعل {rate}%
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
                        <div className="rounded-lg bg-[#121923] p-2">
                          <div className="text-[10px] text-slate-400">المشاهدات</div>
                          <div className="text-sm font-bold text-white tabular-nums">{st.viewsCount}</div>
                        </div>
                        <div className="rounded-lg bg-[#121923] p-2">
                          <div className="text-[10px] text-slate-400">دخول 3D</div>
                          <div className="text-sm font-bold text-sky-300 tabular-nums">{st.entriesCount}</div>
                        </div>
                        <div className="rounded-lg bg-[#121923] p-2">
                          <div className="text-[10px] text-slate-400">نقرات واتساب</div>
                          <div className="text-sm font-bold text-emerald-300 tabular-nums">{st.whatsappClicks}</div>
                        </div>
                        <div className="rounded-lg bg-[#121923] p-2">
                          <div className="text-[10px] text-slate-400">نقرات إنستغرام</div>
                          <div className="text-sm font-bold text-pink-300 tabular-nums">{st.instagramClicks}</div>
                        </div>
                      </div>

                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#121923]">
                        <div
                          className="h-full rounded-full bg-gradient-to-l from-emerald-400 to-amber-400 transition-all"
                          style={{ width: `${Math.max(4, Math.min(100, contactClicks > 0 ? rate : st.viewsCount > 0 ? 12 : 4))}%` }}
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(reportText);
                                setCopiedBizId(biz.id);
                                soundEngine.playUiClick();
                                window.setTimeout(() => {
                                  setCopiedBizId((prev) => (prev === biz.id ? null : prev));
                                }, 2200);
                              } catch {
                                setStatusMsg('تعذر النسخ التلقائي، استخدم زر الإرسال لواتساب.');
                              }
                            }}
                            className="flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#121923] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-400"
                          >
                            <Copy className="h-3.5 w-3.5 text-amber-300" />
                            {copiedBizId === biz.id ? 'تم نسخ التقرير!' : 'نسخ تقرير التاجر'}
                          </button>

                          <a
                            href={waReportHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex min-h-[34px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500"
                          >
                            <Send className="h-3.5 w-3.5" />
                            إرسال التقرير واتساب
                          </a>
                        </div>

                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={async () => {
                            setBusyAction(true);
                            try {
                              await onResetAdStats(biz.id);
                              soundEngine.playUiClick();
                              setStatusMsg(`تم تصفير عدّاد "${biz.name}" لبداية فترة جديدة.`);
                            } finally {
                              setBusyAction(false);
                            }
                          }}
                          className="flex min-h-[34px] items-center gap-1 rounded-lg border border-white/10 bg-[#121923] px-2.5 py-1.5 text-[11px] text-slate-400 hover:text-white"
                        >
                          <RotateCcw className="h-3 w-3" />
                          تصفير العدّاد
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 1: SITE SETTINGS */}
          {tab === 'site' && (
            <form onSubmit={handleSaveConfig} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">اسم الموقع في الشريط العلوي</label>
                  <input
                    type="text"
                    value={draftConfig.siteTitle}
                    onChange={(e) => setDraftConfig({ ...draftConfig, siteTitle: e.target.value })}
                    maxLength={60}
                    className="min-h-[42px] w-full rounded-lg border border-white/15 bg-[#1a2330] px-3 py-2 text-base text-white focus:border-amber-400 focus:outline-none sm:text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    سعر افتراضي للمحل في لوحة الأدمن ($ · مخفي عن الزوار)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    value={draftConfig.adPackagePriceUsd}
                    onChange={(e) =>
                      setDraftConfig({ ...draftConfig, adPackagePriceUsd: Number(e.target.value) || 25 })
                    }
                    className="min-h-[42px] w-full rounded-lg border border-white/15 bg-[#1a2330] px-3 py-2 text-base text-white focus:border-amber-400 focus:outline-none sm:text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">نص التوجيه على خريطة سوريا</label>
                <input
                  type="text"
                  value={draftConfig.mapBannerText}
                  onChange={(e) => setDraftConfig({ ...draftConfig, mapBannerText: e.target.value })}
                  maxLength={200}
                  className="min-h-[42px] w-full rounded-lg border border-white/15 bg-[#1a2330] px-3 py-2 text-base text-white focus:border-amber-400 focus:outline-none sm:text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">شريط تنويه عام (اختياري)</label>
                <input
                  type="text"
                  placeholder="مثال: علّق على ريل @Syria3d.sy ودعم محافظتك بالمعركة الحية..."
                  value={draftConfig.announcementText}
                  onChange={(e) => setDraftConfig({ ...draftConfig, announcementText: e.target.value })}
                  maxLength={250}
                  className="min-h-[42px] w-full rounded-lg border border-white/15 bg-[#1a2330] px-3 py-2 text-base text-white focus:border-amber-400 focus:outline-none sm:text-sm"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">حساب إنستغرام الرسمي</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={draftConfig.officialInstagram}
                    onChange={(e) => setDraftConfig({ ...draftConfig, officialInstagram: e.target.value })}
                    className="min-h-[42px] w-full rounded-lg border border-white/15 bg-[#1a2330] px-3 py-2 text-left text-base text-white focus:border-amber-400 focus:outline-none sm:text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">واتساب داخلي للتنسيق (مخفي عن الزوار)</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={draftConfig.adContactWhatsapp}
                    onChange={(e) => setDraftConfig({ ...draftConfig, adContactWhatsapp: e.target.value })}
                    className="min-h-[42px] w-full rounded-lg border border-white/15 bg-[#1a2330] px-3 py-2 text-left text-base text-white focus:border-amber-400 focus:outline-none sm:text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">إضاءة الموقع الافتراضية</label>
                  <select
                    value={draftConfig.defaultTimeOfDay}
                    onChange={(e) => setDraftConfig({ ...draftConfig, defaultTimeOfDay: e.target.value as TimeOfDay })}
                    className="min-h-[42px] w-full rounded-lg border border-white/15 bg-[#1a2330] px-3 py-2 text-base text-white focus:border-amber-400 focus:outline-none sm:text-sm"
                  >
                    <option value="day">نهار</option>
                    <option value="sunset">غروب</option>
                    <option value="night">ليل</option>
                  </select>
                </div>
              </div>

              {draftConfig.hiddenSeedIds.length > 0 && (
                <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#1a2330] p-3 text-xs">
                  <span>يوجد {draftConfig.hiddenSeedIds.length} مباني افتراضية مخفية.</span>
                  <button
                    type="button"
                    onClick={() => setDraftConfig({ ...draftConfig, hiddenSeedIds: [] })}
                    className="flex items-center gap-1 rounded-lg bg-amber-500/20 px-3 py-1.5 font-semibold text-amber-300 hover:bg-amber-500/30"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    استعادة المباني المخفية
                  </button>
                </div>
              )}

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                >
                  <Check className="h-4 w-4" />
                  {savingConfig ? 'جاري الحفظ...' : 'حفظ إعدادات الموقع'}
                </button>
              </div>

              <div className="mt-4 space-y-3 rounded-xl border border-emerald-500/30 bg-[#18212e] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-emerald-300">
                      فحص الربط المباشر مع Google Sheet (المتابعين والمعلّقين)
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      جرّب البحث عن أي اسم حساب إنستغرام للتأكد من قراءته مباشرة من ملف Google Sheet المعتمد.
                    </p>
                  </div>
                  <span className="rounded-md bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
                    الربط مفعّل
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    dir="ltr"
                    placeholder="@username"
                    value={sheetTestUser}
                    onChange={(e) => setSheetTestUser(e.target.value)}
                    className="min-h-[40px] flex-1 rounded-lg border border-white/15 bg-[#121923] px-3 py-2 text-left text-sm text-white focus:border-amber-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={sheetTestBusy}
                    onClick={() => void handleTestSheetUser()}
                    className="min-h-[40px] rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {sheetTestBusy ? 'جاري الفحص...' : 'فحص الحساب'}
                  </button>
                </div>

                {sheetTestResult && (
                  <div
                    className={`rounded-lg border px-3 py-2 text-xs ${
                      sheetTestResult.error
                        ? 'border-rose-500/40 bg-rose-950/40 text-rose-200'
                        : sheetTestResult.found
                          ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
                          : 'border-amber-500/40 bg-amber-950/40 text-amber-200'
                    }`}
                  >
                    {sheetTestResult.error
                      ? sheetTestResult.error
                      : sheetTestResult.found
                        ? `موجود في القائمة (${sheetTestResult.username}) · عدد التطابقات: ${sheetTestResult.count ?? 1}`
                        : `غير موجود في القائمة (${sheetTestResult.username || sheetTestUser}) · النتيجة: found=false`}
                  </div>
                )}
              </div>
            </form>
          )}

          {/* TAB 2: BUSINESSES MANAGEMENT */}
          {tab === 'businesses' && (
            <div className="space-y-3">
              {editingBiz && (
                <div className="rounded-xl border border-amber-400/50 bg-[#18212e] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-amber-300">تعديل مشروع: {editingBiz.name}</h3>
                    <button
                      type="button"
                      onClick={() => setEditingBiz(null)}
                      className="text-xs text-slate-400 hover:text-white"
                    >
                      إلغاء
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <input
                      type="text"
                      value={editingBiz.name}
                      onChange={(e) => setEditingBiz({ ...editingBiz, name: e.target.value })}
                      placeholder="اسم المشروع"
                      className="rounded-lg border border-white/15 bg-[#121923] px-3 py-2 text-xs text-white"
                    />
                    <select
                      value={editingBiz.category}
                      onChange={(e) => setEditingBiz({ ...editingBiz, category: e.target.value as BusinessCategory })}
                      className="rounded-lg border border-white/15 bg-[#121923] px-3 py-2 text-xs text-white"
                    >
                      {(Object.keys(CATEGORY_LABELS) as BusinessCategory[]).map((cat) => (
                        <option key={cat} value={cat}>
                          {CATEGORY_LABELS[cat]}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      dir="ltr"
                      value={editingBiz.whatsapp}
                      onChange={(e) => setEditingBiz({ ...editingBiz, whatsapp: e.target.value })}
                      placeholder="واتساب"
                      className="rounded-lg border border-white/15 bg-[#121923] px-3 py-2 text-left text-xs text-white"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <select
                      value={editingBiz.governorateId}
                      onChange={(e) => {
                        const gId = e.target.value as GovernorateId;
                        const gov = getGovernorateById(gId);
                        setEditingBiz({
                          ...editingBiz,
                          governorateId: gId,
                          neighborhoodId: gov.neighborhoods[0].id,
                        });
                      }}
                      className="rounded-lg border border-white/15 bg-[#121923] px-3 py-2 text-xs text-white"
                    >
                      {GOVERNORATES.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={editingBiz.neighborhoodId}
                      onChange={(e) => setEditingBiz({ ...editingBiz, neighborhoodId: e.target.value })}
                      className="rounded-lg border border-white/15 bg-[#121923] px-3 py-2 text-xs text-white"
                    >
                      {getGovernorateById(editingBiz.governorateId).neighborhoods.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      dir="ltr"
                      value={editingBiz.instagramHandle}
                      onChange={(e) => setEditingBiz({ ...editingBiz, instagramHandle: e.target.value })}
                      placeholder="إنستغرام"
                      className="rounded-lg border border-white/15 bg-[#121923] px-3 py-2 text-left text-xs text-white"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <textarea
                      rows={2}
                      value={editingBiz.description}
                      onChange={(e) => setEditingBiz({ ...editingBiz, description: e.target.value })}
                      className="sm:col-span-2 w-full rounded-lg border border-white/15 bg-[#121923] px-3 py-2 text-xs text-white"
                    />
                    <div className="rounded-lg border border-amber-500/25 bg-[#121923] p-2">
                      <label className="mb-1 block text-[11px] font-semibold text-amber-300">
                        التسعيرة المتفق عليها ($ · سري للأدمن)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={10000}
                        value={editingBiz.planAmountUsd}
                        onChange={(e) =>
                          setEditingBiz({
                            ...editingBiz,
                            planAmountUsd: Math.max(1, Math.min(10000, Number(e.target.value) || 1)),
                          })
                        }
                        className="w-full rounded-md border border-white/15 bg-[#18212e] px-2.5 py-1.5 text-xs font-bold text-amber-200 tabular-nums"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <label className="cursor-pointer rounded-lg border border-white/15 bg-[#121923] px-2.5 py-1.5 text-[11px] text-amber-300">
                        تحديث اللوغو
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const url = await compressImageToDataUrl(f, 320, 0.78);
                            setEditingBiz({ ...editingBiz, logoDataUrl: url });
                          }}
                        />
                      </label>
                      <label className="cursor-pointer rounded-lg border border-white/15 bg-[#121923] px-2.5 py-1.5 text-[11px] text-amber-300">
                        تحديث الصورة
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const url = await compressImageToDataUrl(f, 480, 0.78);
                            setEditingBiz({ ...editingBiz, photoDataUrl: url });
                          }}
                        />
                      </label>
                    </div>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={async () => {
                        setBusyAction(true);
                        try {
                          await onUpdateBusiness(editingBiz.id, {
                            name: editingBiz.name,
                            category: editingBiz.category,
                            governorateId: editingBiz.governorateId,
                            neighborhoodId: editingBiz.neighborhoodId,
                            instagramHandle: editingBiz.instagramHandle,
                            whatsapp: editingBiz.whatsapp,
                            description: editingBiz.description,
                            accentColor: editingBiz.accentColor,
                            logoDataUrl: editingBiz.logoDataUrl,
                            photoDataUrl: editingBiz.photoDataUrl,
                            planAmountUsd: editingBiz.planAmountUsd,
                          });
                          soundEngine.playSuccessChime();
                          setEditingBiz(null);
                          setStatusMsg('تم تحديث بيانات المحل التجاري والتسعيرة الداخلية.');
                        } finally {
                          setBusyAction(false);
                        }
                      }}
                      className="rounded-lg bg-amber-500 px-4 py-1.5 text-xs font-bold text-slate-950"
                    >
                      حفظ التعديلات
                    </button>
                  </div>
                </div>
              )}

              {businesses.map((biz) => {
                const gov = getGovernorateById(biz.governorateId);
                const st = adStats[biz.id];
                return (
                  <div
                    key={biz.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#18212e] p-3.5"
                  >
                    <div>
                      <div className="text-[11px] text-amber-400">
                        {CATEGORY_LABELS[biz.category]} · {gov.name} ·{' '}
                        {biz.isSeed ? 'نموذج جاهز' : `تسعيرة خاصة: $${biz.planAmountUsd}`}
                      </div>
                      <div className="font-display text-sm font-bold text-white">{biz.name}</div>
                      <div className="text-xs text-slate-400" dir="ltr">
                        {biz.instagramHandle} · {biz.whatsapp}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-300 tabular-nums">
                        <span>المشاهدات: {st?.viewsCount || 0}</span>
                        <span>·</span>
                        <span>دخول 3D: {st?.entriesCount || 0}</span>
                        <span>·</span>
                        <span className="text-emerald-300">
                          تواصل: {(st?.whatsappClicks || 0) + (st?.instagramClicks || 0)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onJumpToEntity('business', biz.governorateId, biz.neighborhoodId, biz.id);
                          onClose();
                        }}
                        className="rounded-lg border border-white/15 bg-[#121923] px-2.5 py-1.5 text-xs text-slate-200 hover:border-amber-400"
                      >
                        عرض 3D
                      </button>

                      {!biz.isSeed && (
                        <button
                          type="button"
                          onClick={() => setEditingBiz(biz)}
                          className="flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-300"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          تعديل
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={async () => {
                          setBusyAction(true);
                          try {
                            await onDeleteEntity('business', biz.id, biz.isSeed);
                            setStatusMsg(biz.isSeed ? 'تم إخفاء النموذج الافتراضي.' : 'تم حذف المشروع.');
                          } finally {
                            setBusyAction(false);
                          }
                        }}
                        className="flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-950/40 px-2.5 py-1.5 text-xs text-rose-300 hover:bg-rose-900/50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {biz.isSeed ? 'إخفاء' : 'حذف'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 3: HOUSES MANAGEMENT */}
          {tab === 'houses' && (
            <div className="space-y-3">
              {editingHouse && (
                <div className="rounded-xl border border-amber-400/50 bg-[#18212e] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-amber-300">تعديل بيت: {editingHouse.instagramHandle}</h3>
                    <button
                      type="button"
                      onClick={() => setEditingHouse(null)}
                      className="text-xs text-slate-400 hover:text-white"
                    >
                      إلغاء
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <input
                      type="text"
                      dir="ltr"
                      value={editingHouse.instagramHandle}
                      onChange={(e) => setEditingHouse({ ...editingHouse, instagramHandle: e.target.value })}
                      className="rounded-lg border border-white/15 bg-[#121923] px-3 py-2 text-left text-xs text-white"
                    />
                    <select
                      value={editingHouse.style}
                      onChange={(e) => setEditingHouse({ ...editingHouse, style: e.target.value as HouseStyle })}
                      className="rounded-lg border border-white/15 bg-[#121923] px-3 py-2 text-xs text-white"
                    >
                      {(Object.keys(HOUSE_STYLE_LABELS) as HouseStyle[]).map((s) => (
                        <option key={s} value={s}>
                          {HOUSE_STYLE_LABELS[s]}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        max={4}
                        aria-label="عدد الطوابق (1-4)"
                        title="عدد الطوابق (1-4)"
                        value={editingHouse.floors}
                        onChange={(e) =>
                          setEditingHouse({
                            ...editingHouse,
                            floors: Math.max(1, Math.min(4, Number(e.target.value) || 1)),
                          })
                        }
                        className="w-full rounded-lg border border-white/15 bg-[#121923] px-3 py-2 text-xs text-white"
                      />
                      <span className="shrink-0 text-[11px] text-amber-300">طابق (1-4)</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <select
                      value={editingHouse.governorateId}
                      onChange={(e) => {
                        const gId = e.target.value as GovernorateId;
                        const gov = getGovernorateById(gId);
                        setEditingHouse({
                          ...editingHouse,
                          governorateId: gId,
                          neighborhoodId: gov.neighborhoods[0].id,
                        });
                      }}
                      className="rounded-lg border border-white/15 bg-[#121923] px-3 py-2 text-xs text-white"
                    >
                      {GOVERNORATES.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={editingHouse.neighborhoodId}
                      onChange={(e) => setEditingHouse({ ...editingHouse, neighborhoodId: e.target.value })}
                      className="rounded-lg border border-white/15 bg-[#121923] px-3 py-2 text-xs text-white"
                    >
                      {getGovernorateById(editingHouse.governorateId).neighborhoods.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <input
                    type="text"
                    value={editingHouse.welcomeNote || ''}
                    onChange={(e) => setEditingHouse({ ...editingHouse, welcomeNote: e.target.value })}
                    placeholder="رسالة البيت الترحيبية"
                    className="w-full rounded-lg border border-white/15 bg-[#121923] px-3 py-2 text-xs text-white"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={async () => {
                        setBusyAction(true);
                        try {
                          await onUpdateHouse(editingHouse.id, {
                            instagramHandle: editingHouse.instagramHandle,
                            governorateId: editingHouse.governorateId,
                            neighborhoodId: editingHouse.neighborhoodId,
                            style: editingHouse.style,
                            accentColor: editingHouse.accentColor,
                            floors: editingHouse.floors,
                            welcomeNote: editingHouse.welcomeNote,
                          });
                          soundEngine.playSuccessChime();
                          setEditingHouse(null);
                          setStatusMsg('تم تحديث بيانات البيت بنجاح.');
                        } finally {
                          setBusyAction(false);
                        }
                      }}
                      className="rounded-lg bg-amber-500 px-4 py-1.5 text-xs font-bold text-slate-950"
                    >
                      حفظ التعديلات
                    </button>
                  </div>
                </div>
              )}

              {/* Batch Reel Comments & Battle Soldier Sync (Google Sheet Column A -> Auto-Build + Battle Drop) */}
              <div className="rounded-xl border border-amber-400/35 bg-[#18212e] p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                  <Swords className="h-4 w-4" />
                  <span>مزامنة تعليقات ريلز @Syria3d.sy (بناء تلقائي + إنزال جنود المعركة)</span>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-400">
                  الصق أسماء المعلّقين من العمود A بـ Google Sheet (سطر لكل حساب، ويمكن كتابة اسم المحافظة بجانب الاسم مثل:{' '}
                  <span dir="ltr" className="font-mono text-amber-200">@ahmad.sy حلب</span>).
                </p>
                <textarea
                  rows={3}
                  value={batchText}
                  onChange={(e) => setBatchText(e.target.value)}
                  placeholder={'@ahmad.sy دمشق\n@sara_99 حلب\n@omar.sy اللاذقية'}
                  className="w-full rounded-lg border border-white/15 bg-[#121923] p-2.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="المحافظة الافتراضية"
                      value={batchDefaultGov}
                      onChange={(e) => setBatchDefaultGov(e.target.value as GovernorateId)}
                      className="min-h-[36px] rounded-lg border border-white/15 bg-[#121923] px-2.5 text-xs text-white"
                    >
                      {GOVERNORATES.map((g) => (
                        <option key={g.id} value={g.id}>
                          افتراضي: {g.name}
                        </option>
                      ))}
                    </select>
                    <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-300">
                      <input
                        type="checkbox"
                        checked={batchDropOnly}
                        onChange={(e) => setBatchDropOnly(e.target.checked)}
                        className="accent-amber-500"
                      />
                      <span>إنزال جنود للمعركة فقط (بدون بناء بيوت)</span>
                    </label>
                  </div>
                  <button
                    type="button"
                    disabled={batchBusy || !batchText.trim()}
                    onClick={() => void handleBatchSyncComments()}
                    className="flex min-h-[36px] items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                  >
                    <Swords className="h-3.5 w-3.5" />
                    <span>{batchBusy ? 'جارٍ المزامنة...' : 'تنفيذ البناء وإنزال الجنود'}</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#18212e] p-3">
                <input
                  type="text"
                  value={houseSearch}
                  onChange={(e) => {
                    setHouseSearch(e.target.value);
                    setHousesLimit(40);
                  }}
                  placeholder="ابحث بحساب إنستغرام أو اسم المحافظة..."
                  className="min-h-[38px] flex-1 rounded-lg border border-white/15 bg-[#121923] px-3 py-1.5 text-xs text-white placeholder:text-slate-500"
                />
                <span className="text-xs text-slate-400 tabular-nums">إجمالي البيوت: {houses.length}</span>
              </div>

              {(() => {
                const q = houseSearch.trim().toLowerCase();
                const filteredAdminHouses = q
                  ? houses.filter((h) => {
                      const govName = getGovernorateById(h.governorateId).name.toLowerCase();
                      return h.instagramHandle.toLowerCase().includes(q) || govName.includes(q);
                    })
                  : houses;
                return (
                  <>
                    {filteredAdminHouses.slice(0, housesLimit).map((house) => {
                      const gov = getGovernorateById(house.governorateId);
                      return (
                        <div
                          key={house.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#18212e] p-3.5"
                        >
                          <div>
                            <div className="text-[11px] text-slate-400">
                              {gov.name} · {HOUSE_STYLE_LABELS[house.style]} · {house.floors} طوابق
                            </div>
                            <div className="font-display text-sm font-bold text-white" dir="ltr">
                              {house.instagramHandle}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onJumpToEntity('house', house.governorateId, house.neighborhoodId, house.id);
                                onClose();
                              }}
                              className="rounded-lg border border-white/15 bg-[#121923] px-2.5 py-1.5 text-xs text-slate-200 hover:border-amber-400"
                            >
                              عرض 3D
                            </button>

                            {!house.isSeed && (
                              <button
                                type="button"
                                onClick={() => setEditingHouse(house)}
                                className="flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-300"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                تعديل
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={async () => {
                                setBusyAction(true);
                                try {
                                  await onDeleteEntity('house', house.id, house.isSeed);
                                  setStatusMsg(house.isSeed ? 'تم إخفاء البيت الافتراضي.' : 'تم حذف البيت.');
                                } finally {
                                  setBusyAction(false);
                                }
                              }}
                              className="flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-950/40 px-2.5 py-1.5 text-xs text-rose-300 hover:bg-rose-900/50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              {house.isSeed ? 'إخفاء' : 'حذف'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                    {filteredAdminHouses.length > housesLimit && (
                      <button
                        type="button"
                        onClick={() => setHousesLimit((n) => n + 60)}
                        className="w-full rounded-xl border border-amber-400/35 bg-amber-500/10 py-2.5 text-xs font-bold text-amber-300 hover:bg-amber-500/20"
                      >
                        عرض المزيد ({filteredAdminHouses.length - housesLimit} متبقي)
                      </button>
                    )}
                  </>
                );
              })()}
            </div>
          )}

          {/* TAB 4: GOVERNORATES & NEIGHBORHOODS */}
          {tab === 'locations' && (
            <form onSubmit={handleSaveConfig} className="space-y-4">
              <p className="text-xs text-slate-400">
                يمكنك تعديل الوصف الظاهر على بطاقة كل محافظة على الخريطة أو تعديل مسميات الأحياء.
              </p>
              <div className="space-y-3">
                {GOVERNORATES.map((gov) => (
                  <div key={gov.id} className="rounded-xl border border-white/10 bg-[#18212e] p-3.5 space-y-2.5">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <div className="w-28 font-display text-sm font-bold text-amber-300">{gov.name}</div>
                      <input
                        type="text"
                        placeholder={gov.landmarkName}
                        value={draftConfig.governorateSubtitles[gov.id] ?? ''}
                        onChange={(e) =>
                          setDraftConfig({
                            ...draftConfig,
                            governorateSubtitles: {
                              ...draftConfig.governorateSubtitles,
                              [gov.id]: e.target.value,
                            },
                          })
                        }
                        className="flex-1 rounded-lg border border-white/15 bg-[#121923] px-3 py-1.5 text-xs text-white"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                      {gov.neighborhoods.map((n) => (
                        <input
                          key={n.id}
                          type="text"
                          placeholder={n.name}
                          value={draftConfig.neighborhoodNames[n.id] ?? ''}
                          onChange={(e) =>
                            setDraftConfig({
                              ...draftConfig,
                              neighborhoodNames: {
                                ...draftConfig.neighborhoodNames,
                                [n.id]: e.target.value,
                              },
                            })
                          }
                          className="rounded-lg border border-white/10 bg-[#121923] px-2.5 py-1.5 text-[11px] text-slate-200"
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400"
                >
                  <Check className="h-4 w-4" />
                  {savingConfig ? 'جاري الحفظ...' : 'حفظ تعديلات المحافظات والأحياء'}
                </button>
              </div>
            </form>
          )}

          {/* TAB 5: ORDERS / BILLING */}
          {tab === 'orders' && (
            <div className="space-y-2.5">
              {orders.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-[#18212e] p-8 text-center text-xs text-slate-400">
                  لا توجد فواتير مشاريع مضافة بعد. عند إضافة مشروع من لوحة الأدمن يتم تسجيل فاتورته هنا تلقائياً.
                </div>
              ) : (
                orders.map((ord) => (
                  <div
                    key={ord.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#18212e] p-3.5 text-xs"
                  >
                    <div>
                      <div className="font-bold text-white" dir="ltr">
                        {ord.businessId}
                      </div>
                      <div className="text-slate-400" dir="ltr">
                        {ord.contactPhone} · {ord.paymentMethod === 'field_visit' ? 'زيارة ميدانية' : ord.paymentMethod}
                      </div>
                    </div>
                    <div className="rounded-lg bg-emerald-500/20 px-3 py-1 font-bold text-emerald-300 tabular-nums">
                      ${ord.amountUsd} USD · مدفوع
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
