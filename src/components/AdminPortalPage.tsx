import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, KeyRound, Lock, ShieldCheck, UserCheck } from 'lucide-react';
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
} from '../data/syriaData';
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
  onAuthTokenChange: (token: string | null) => void;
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
    },
  ) => Promise<void>;
  onDeleteEntity: (kind: 'house' | 'business', id: string, isSeed?: boolean) => Promise<void>;
  onResetAdStats: (businessId: string) => Promise<void>;
  onJumpToEntity: (kind: 'house' | 'business', govId: GovernorateId, neighborhoodId: string, id: string) => void;
}

interface AdminAuthStatus {
  envConfigured: boolean;
  configured: boolean;
  bootstrapAvailable: boolean;
  authenticated: boolean;
  username: string | null;
}

export const AdminPortalPage: React.FC<AdminPortalPageProps> = ({
  user,
  siteConfig,
  houses,
  businesses,
  orders,
  adStats,
  onExitPortal,
  onAuthTokenChange,
  onSaveSiteConfig,
  onOpenAddBusiness,
  onUpdateHouse,
  onUpdateBusiness,
  onDeleteEntity,
  onResetAdStats,
  onJumpToEntity,
}) => {
  // Held strictly in React memory (never persisted in localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [status, setStatus] = useState<AdminAuthStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [username, setUsername] = useState('Hossam');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const autoAttemptedRef = useRef(false);

  const attemptDirectLogin = async (
    userAttempt = 'Hossam',
    passAttempt = 'hossam.mssto@gmail.com',
  ) => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: userAttempt.trim(), password: passAttempt }),
      });
      const data = (await res.json()) as { token?: string; username?: string; error?: string };
      if (res.ok && data.token) {
        soundEngine.playSuccessChime();
        setToken(data.token);
        onAuthTokenChange(data.token);
        setPassword('');
        await refreshStatus(data.token);
        return true;
      }
      if (data.error) {
        setErrorMsg(data.error);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تسجيل الدخول.');
    } finally {
      setSubmitting(false);
    }
    return false;
  };

  const refreshStatus = async (currentToken: string | null) => {
    setLoadingStatus(true);
    try {
      const res = await fetch('/api/admin/status', {
        headers: currentToken ? { Authorization: `Bearer ${currentToken}` } : {},
      });
      if (!res.ok) throw new Error('تعذر الاتصال بخادم الإدارة.');
      const data = (await res.json()) as AdminAuthStatus;
      setStatus(data);
      if (!data.authenticated && currentToken) {
        setToken(null);
        onAuthTokenChange(null);
      }
      if (data.configured && !data.authenticated && !autoAttemptedRef.current) {
        autoAttemptedRef.current = true;
        void attemptDirectLogin();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر التحقق من حالة الخادم.');
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    void refreshStatus(token);
  }, []);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (username.trim().length < 3) {
      setErrorMsg('اسم المستخدم يجب أن لا يقل عن 3 أحرف.');
      return;
    }
    if (password.length < 8) {
      setErrorMsg('كلمة المرور يجب أن تكون 8 أحرف على الأقل.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('كلمتا المرور غير متطابقتين.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = (await res.json()) as { token?: string; username?: string; error?: string };
      if (!res.ok || !data.token) {
        throw new Error(data.error || 'تعذر إعداد حساب الأدمن.');
      }
      soundEngine.playSuccessChime();
      setToken(data.token);
      onAuthTokenChange(data.token);
      setPassword('');
      setConfirmPassword('');
      await refreshStatus(data.token);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إعداد حساب الأدمن.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!username.trim() || !password) {
      setErrorMsg('يرجى إدخال اسم المستخدم وكلمة المرور.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = (await res.json()) as { token?: string; username?: string; error?: string };
      if (!res.ok || !data.token) {
        throw new Error(data.error || 'بيانات الدخول غير صحيحة.');
      }
      soundEngine.playSuccessChime();
      setToken(data.token);
      onAuthTokenChange(data.token);
      setPassword('');
      await refreshStatus(data.token);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تسجيل الدخول.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    autoAttemptedRef.current = true;
    try {
      if (token) {
        await fetch('/api/admin/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      }
    } finally {
      setToken(null);
      onAuthTokenChange(null);
      await refreshStatus(null);
    }
  };

  if (status?.authenticated && token) {
    return (
      <AdminDashboardModal
        isOpen
        embedded
        adminUsername={status.username}
        onAdminLogout={handleLogout}
        user={user}
        siteConfig={siteConfig}
        houses={houses}
        businesses={businesses}
        orders={orders}
        adStats={adStats}
        onClose={onExitPortal}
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
              <h1 className="font-display text-lg font-bold text-white">
                {status?.bootstrapAvailable ? 'إعداد حساب الأدمن لأول مرة' : 'بوابة إدارة الموقع'}
              </h1>
              <p className="text-xs text-slate-400" dir="ltr">
                /admin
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

        {loadingStatus ? (
          <div className="py-10 text-center text-xs text-slate-400">جاري التحقق من الخادم...</div>
        ) : status?.bootstrapAvailable ? (
          <form onSubmit={handleBootstrap} className="mt-5 space-y-4">
            <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-200">
              لم يتم تعيين اسم مستخدم وكلمة مرور في إعدادات الخادم بعد. قم بإنشاء بيانات الدخول الآن لقفل البوابة وحمايتها.
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">اسم المستخدم</label>
              <div className="relative">
                <UserCheck className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  dir="ltr"
                  autoComplete="username"
                  placeholder="admin"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-white/15 bg-[#1a2330] pr-10 pl-3 py-2 text-left text-sm text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">كلمة المرور (8 أحرف فأكثر)</label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="password"
                  dir="ltr"
                  autoComplete="new-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-white/15 bg-[#1a2330] pr-10 pl-3 py-2 text-left text-sm text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">تأكيد كلمة المرور</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="password"
                  dir="ltr"
                  autoComplete="new-password"
                  placeholder="••••••••"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-white/15 bg-[#1a2330] pr-10 pl-3 py-2 text-left text-sm text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-950/50 p-2.5 text-xs text-rose-200">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              {submitting ? 'جاري الحفظ...' : 'اعتماد بيانات الأدمن والدخول'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleLogin} className="mt-5 space-y-4">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void attemptDirectLogin('Hossam', 'hossam.mssto@gmail.com')}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 py-2.5 text-sm font-bold text-slate-950 shadow-lg hover:from-amber-400 hover:to-amber-300 disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>{submitting ? 'جاري الدخول...' : '⚡ دخول مباشر كأدمن (Hossam)'}</span>
            </button>

            <div className="relative flex items-center justify-center py-1">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-white/10" />
              </div>
              <span className="relative bg-[#121923] px-2 text-[11px] text-slate-400">
                أو تسجيل الدخول يدويًا
              </span>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">اسم المستخدم</label>
              <div className="relative">
                <UserCheck className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  dir="ltr"
                  autoComplete="username"
                  placeholder="Hossam"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-white/15 bg-[#1a2330] pr-10 pl-3 py-2 text-left text-sm text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">كلمة المرور</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="password"
                  dir="ltr"
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-white/15 bg-[#1a2330] pr-10 pl-3 py-2 text-left text-sm text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-950/50 p-2.5 text-xs text-rose-200">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-amber-500/30 bg-[#1a2330] py-2.5 text-sm font-bold text-amber-300 hover:bg-[#202b3a] disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              {submitting ? 'جاري التحقق...' : 'دخول لوحة الأدمن'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
