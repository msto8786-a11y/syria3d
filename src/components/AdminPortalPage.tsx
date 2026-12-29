import React, { useState } from 'react';
import { ArrowRight, LogIn, LogOut, ShieldCheck } from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  AdStatsRecord,
  BusinessCategory,
  BusinessOrderRecord,
  BusinessRecord,
  GovernorateId,
  HouseRecord,
  HouseStyle,
  SiteConfig,
  VipUpgradeId,
} from '../data/syriaData';
import {
  ADMIN_EMAIL,
  isAdminUser,
  signInWithGoogleAdmin,
  signOutUser,
} from '../services/firebase';
import { AdminDashboardModal } from './AdminDashboardModal';
import { soundEngine } from '../utils/soundEffects';

interface AdminPortalPageProps {
  user: User | null;
  siteConfig: SiteConfig;
  houses: HouseRecord[];
  businesses: BusinessRecord[];
  orders: BusinessOrderRecord[];
  adStats: Record<string, AdStatsRecord>;
  onExitPortal: () => void;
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
      vipUpgrades?: VipUpgradeId[];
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
    },
  ) => Promise<void>;
  onDeleteEntity: (kind: 'house' | 'business', id: string, isSeed?: boolean) => Promise<void>;
  onResetAdStats: (businessId: string) => Promise<void>;
  onJumpToEntity: (kind: 'house' | 'business', govId: GovernorateId, neighborhoodId: string, id: string) => void;
}

export const AdminPortalPage: React.FC<AdminPortalPageProps> = ({
  user,
  siteConfig,
  houses,
  businesses,
  orders,
  adStats,
  onExitPortal,
  onStartReelsMode,
  onSaveSiteConfig,
  onOpenAddBusiness,
  onUpdateHouse,
  onUpdateBusiness,
  onDeleteEntity,
  onResetAdStats,
  onJumpToEntity,
}) => {
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const authorizedAdmin = isAdminUser(user) && Boolean(user?.emailVerified);

  const handleGoogleSignIn = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const signedInUser = await signInWithGoogleAdmin();
      if (!isAdminUser(signedInUser) || !signedInUser.emailVerified) {
        setErrorMsg(
          `الحساب (${signedInUser.email || 'غير معروف'}) غير مخوّل للدخول إلى لوحة الإدارة. يرجى تسجيل الدخول بحساب الأدمن المعتمد.`,
        );
        return;
      }
      soundEngine.playSuccessChime();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'تعذر إتمام تسجيل الدخول بحساب Google. تأكد من السماح بالنوافذ المنبثقة ثم حاول مجدداً.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await signOutUser();
    } finally {
      setSubmitting(false);
    }
  };

  if (authorizedAdmin) {
    return (
      <AdminDashboardModal
        isOpen
        embedded
        adminUsername={user?.displayName || user?.email || 'Admin'}
        onAdminLogout={() => void handleLogout()}
        user={user}
        siteConfig={siteConfig}
        houses={houses}
        businesses={businesses}
        orders={orders}
        adStats={adStats}
        onClose={onExitPortal}
        onStartReelsMode={onStartReelsMode}
        onSaveSiteConfig={onSaveSiteConfig}
        onOpenAddBusiness={onOpenAddBusiness}
        onUpdateHouse={onUpdateHouse}
        onUpdateBusiness={onUpdateBusiness}
        onDeleteEntity={onDeleteEntity}
        onResetAdStats={onResetAdStats}
        onJumpToEntity={(kind, govId, hoodId, id) => {
          onJumpToEntity(kind, govId, hoodId, id);
          onExitPortal();
        }}
      />
    );
  }

  return (
    <div
      className="custom-scroll flex h-[100dvh] max-h-[100dvh] w-screen items-center justify-center overflow-y-auto bg-[#0b1220] p-4 text-[#f5f2eb]"
      dir="rtl"
    >
      <div className="w-full max-w-md rounded-2xl border border-amber-500/30 bg-[#121923] p-6 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-white">بوابة إدارة الموقع</h1>
              <p className="text-xs text-slate-400" dir="ltr">
                Private Portal · Google Sign-In
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onExitPortal}
            className="flex min-h-[36px] items-center gap-1 rounded-lg border border-white/10 bg-[#1a2330] px-2.5 text-xs text-slate-300 hover:text-white"
          >
            <ArrowRight className="h-3.5 w-3.5" />
            الموقع
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 p-3.5 text-xs leading-relaxed text-amber-100">
            الدخول إلى لوحة الإدارة محميّ بالكامل عبر <strong>حساب Google المعتمد</strong> لقاعدة البيانات، بدون كلمات مرور محلية.
          </div>

          {user && !authorizedAdmin && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/50 p-3 text-xs leading-relaxed text-rose-200">
              أنت مسجّل حالياً بحساب <span dir="ltr" className="font-bold">{user.email}</span>، وهو ليس حساب الأدمن المعتمد (
              <span dir="ltr" className="font-semibold">{ADMIN_EMAIL}</span>).
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/50 p-2.5 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleGoogleSignIn()}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 py-3 text-sm font-bold text-slate-950 shadow-lg hover:from-amber-400 hover:to-amber-300 disabled:opacity-50"
          >
            <LogIn className="h-4 w-4" />
            <span>{submitting ? 'جاري التحقق عبر Google...' : 'تسجيل الدخول بحساب Google (أدمن)'}</span>
          </button>

          {user && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleLogout()}
              className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#1a2330] py-2.5 text-xs font-semibold text-slate-300 hover:text-white disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>تسجيل الخروج من الحساب الحالي</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
