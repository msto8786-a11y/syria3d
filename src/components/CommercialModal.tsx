import React, { useEffect, useState } from 'react';
import { Store, Upload, CreditCard, X } from 'lucide-react';
import {
  CATEGORY_LABELS,
  GOVERNORATES,
  type BusinessCategory,
  type GovernorateId,
  type PaymentMethod,
} from '../data/syriaData';
import { compressImageToDataUrl } from '../services/firebase';

interface CommercialModalProps {
  isOpen: boolean;
  initialGovId: GovernorateId;
  initialNeighborhoodId: string;
  priceUsd?: number;
  onClose: () => void;
  onSubmitBusiness: (data: {
    name: string;
    category: BusinessCategory;
    governorateId: GovernorateId;
    neighborhoodId: string;
    instagramHandle: string;
    whatsapp: string;
    description: string;
    logoDataUrl?: string;
    photoDataUrl?: string;
    accentColor: string;
    planAmountUsd: number;
    paymentMethod: PaymentMethod;
    cardLast4?: string;
  }) => Promise<void>;
}

const BIZ_COLORS = ['#d97706', '#dc2626', '#0284c7', '#16a34a', '#9333ea', '#e11d48'];

export const CommercialModal: React.FC<CommercialModalProps> = ({
  isOpen,
  initialGovId,
  initialNeighborhoodId,
  priceUsd = 25,
  onClose,
  onSubmitBusiness,
}) => {
  const [govId, setGovId] = useState<GovernorateId>(initialGovId);
  const activeGov = GOVERNORATES.find((g) => g.id === govId) ?? GOVERNORATES[0];
  const [neighborhoodId, setNeighborhoodId] = useState<string>(initialNeighborhoodId);

  const [category, setCategory] = useState<BusinessCategory>('restaurant');
  const [name, setName] = useState('');
  const [instagramHandle, setInstagramHandle] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [description, setDescription] = useState('');
  const [accentColor, setAccentColor] = useState('#d97706');
  const [logoDataUrl, setLogoDataUrl] = useState<string | undefined>();
  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>();
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('field_visit');
  const [agreedPriceUsd, setAgreedPriceUsd] = useState<number>(priceUsd);
  const [cardLast4, setCardLast4] = useState('4242');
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
      setAgreedPriceUsd(priceUsd);
      setErrorMsg(null);
    }
  }, [isOpen, initialGovId, initialNeighborhoodId, priceUsd]);

  if (!isOpen) return null;

  const handleGovChange = (newGovId: GovernorateId) => {
    setGovId(newGovId);
    const found = GOVERNORATES.find((g) => g.id === newGovId);
    if (found) setNeighborhoodId(found.neighborhoods[0].id);
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>, target: 'logo' | 'photo') => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file, target === 'logo' ? 320 : 480, 0.78);
      if (target === 'logo') setLogoDataUrl(compressed);
      else setPhotoDataUrl(compressed);
    } catch {
      setErrorMsg('تعذر تحميل الصورة المختارة.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (name.trim().length < 2) {
      setErrorMsg('يرجى إدخال اسم المطعم أو المشروع التجاري.');
      return;
    }
    if (whatsapp.trim().length < 6) {
      setErrorMsg('يرجى إدخال رقم واتساب صالح للتواصل.');
      return;
    }
    if (description.trim().length < 5) {
      setErrorMsg('يرجى كتابة نبذة مختصرة عن المشروع التجاري.');
      return;
    }

    const safePrice = Math.max(1, Math.min(10000, Math.round(Number(agreedPriceUsd) || priceUsd || 25)));

    setSubmitting(true);
    try {
      await onSubmitBusiness({
        name: name.trim(),
        category,
        governorateId: govId,
        neighborhoodId,
        instagramHandle: instagramHandle.trim() || '@syria.biz',
        whatsapp: whatsapp.trim(),
        description: description.trim(),
        logoDataUrl,
        photoDataUrl,
        accentColor,
        planAmountUsd: safePrice,
        paymentMethod,
        cardLast4: paymentMethod === 'card' ? cardLast4.slice(-4) : undefined,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إضافة المشروع التجاري.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 sm:items-center sm:p-4" dir="rtl">
      <div className="custom-scroll relative max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-amber-500/30 bg-[#121923] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-[#f5f2eb] shadow-2xl sm:rounded-2xl sm:p-6">
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق"
          className="absolute left-4 top-4 flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-[#1a2330] text-slate-300 hover:text-white transition-colors"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-3 pl-10">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400">
            <Store className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-white sm:text-xl">
              إضافة محل تجاري جديد (لوحة الأدمن فقط)
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              يُضاف المحل والتسعيرة المتفق عليها ميدانياً هنا بشكل سري للأدمن، بدون ظهور أي أسعار للزوار في الموقع.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(Object.keys(CATEGORY_LABELS) as BusinessCategory[]).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`min-h-[42px] rounded-lg border py-2 text-xs font-bold transition-colors ${
                  category === cat
                    ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                    : 'border-white/10 bg-[#1a2330] text-slate-300 hover:border-white/25'
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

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
                    {n.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">اسم المشروع التجاري</label>
              <input
                type="text"
                placeholder="مثال: كافيه الياسمين"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={80}
                className="min-h-[44px] w-full rounded-lg border border-white/15 bg-[#1a2330] px-3 py-2.5 text-base text-white focus:border-amber-400 focus:outline-none sm:text-sm"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">حساب إنستغرام</label>
              <input
                type="text"
                dir="ltr"
                placeholder="@restaurant.sy"
                value={instagramHandle}
                onChange={(e) => setInstagramHandle(e.target.value)}
                maxLength={60}
                className="min-h-[44px] w-full rounded-lg border border-white/15 bg-[#1a2330] px-3 py-2.5 text-left text-base text-white focus:border-amber-400 focus:outline-none sm:text-sm"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">رقم الواتساب</label>
              <input
                type="text"
                dir="ltr"
                placeholder="+9639xxxxxxxx"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                maxLength={32}
                className="min-h-[44px] w-full rounded-lg border border-white/15 bg-[#1a2330] px-3 py-2.5 text-left text-base text-white focus:border-amber-400 focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-300">نبذة وتفاصيل الإعلان للزوار</label>
            <textarea
              rows={2}
              placeholder="اكتب نبذة عن مطعمك أو عروضك الحالية..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={400}
              className="w-full rounded-lg border border-white/15 bg-[#1a2330] px-3 py-2 text-base text-white focus:border-amber-400 focus:outline-none sm:text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex min-h-[56px] cursor-pointer items-center justify-between rounded-xl border border-dashed border-white/20 bg-[#1a2330]/70 p-3 hover:border-amber-400/60 transition-colors">
              <div className="flex items-center gap-2.5">
                <Upload className="h-4 w-4 text-amber-400" />
                <div>
                  <div className="text-xs font-bold text-white">رفع الشعار (Logo)</div>
                  <div className="text-[11px] text-slate-400">يظهر على اللوحة 3D</div>
                </div>
              </div>
              {logoDataUrl ? (
                <img src={logoDataUrl} alt="Logo preview" className="h-10 w-10 rounded-lg object-cover" />
              ) : (
                <span className="text-xs text-amber-400">اختيار ملف</span>
              )}
              <input type="file" accept="image/*" onChange={(e) => handleFile(e, 'logo')} className="hidden" />
            </label>

            <label className="flex min-h-[56px] cursor-pointer items-center justify-between rounded-xl border border-dashed border-white/20 bg-[#1a2330]/70 p-3 hover:border-amber-400/60 transition-colors">
              <div className="flex items-center gap-2.5">
                <Upload className="h-4 w-4 text-amber-400" />
                <div>
                  <div className="text-xs font-bold text-white">صورة المكان أو الطبق</div>
                  <div className="text-[11px] text-slate-400">تظهر في بطاقة الإعلان</div>
                </div>
              </div>
              {photoDataUrl ? (
                <img src={photoDataUrl} alt="Photo preview" className="h-10 w-14 rounded-lg object-cover" />
              ) : (
                <span className="text-xs text-amber-400">اختيار ملف</span>
              )}
              <input type="file" accept="image/*" onChange={(e) => handleFile(e, 'photo')} className="hidden" />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">لون العلامة التجارية</label>
              <div className="flex items-center gap-2">
                {BIZ_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setAccentColor(color)}
                    className={`h-8 w-8 rounded-lg border-2 ${
                      accentColor === color ? 'scale-110 border-white' : 'border-transparent opacity-80'
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">طريقة التحصيل والتفعيل</label>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'field_visit', label: 'زيارة ميدانية (فريقنا)' },
                  { id: 'shamcash', label: 'شام كاش' },
                  { id: 'zaincash', label: 'زين كاش' },
                  { id: 'card', label: 'بطاقة بنكية' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMethod(m.id as PaymentMethod)}
                    className={`min-h-[38px] rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                      paymentMethod === m.id
                        ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                        : 'border-white/10 bg-[#1a2330] text-slate-300'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 rounded-xl border border-amber-500/25 bg-[#18212e] p-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-amber-300">
                التسعيرة المتفق عليها مع صاحب المحل ($ USD — سري للأدمن)
              </label>
              <input
                type="number"
                min={1}
                max={10000}
                value={agreedPriceUsd}
                onChange={(e) => setAgreedPriceUsd(Math.max(1, Math.min(10000, Number(e.target.value) || 1)))}
                className="min-h-[42px] w-full rounded-lg border border-amber-400/35 bg-[#111722] px-3 py-2 text-base font-bold text-amber-200 tabular-nums focus:border-amber-400 focus:outline-none sm:text-sm"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                تُحفظ فقط في سجل الفواتير الداخلي للأدمن ولا تظهر للزوار أبداً.
              </p>
            </div>
            <div className="flex items-center rounded-lg border border-emerald-500/25 bg-emerald-950/25 p-3 text-xs leading-relaxed text-emerald-200">
              {paymentMethod === 'field_visit'
                ? 'تحصيل ميداني عبر مندوب الفريق مباشرةً من المحل أو المطعم، ثم تفعيل المجسم 3D فوراً داخل الحي.'
                : 'يتم تفعيل المجسم 3D للمحل داخل الحي وتسجيل القيمة المتفق عليها في تبويب الفواتير للأدمن فقط.'}
            </div>
          </div>

          {paymentMethod === 'card' && (
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-white/10 bg-[#18212e] p-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] text-slate-400">رقم البطاقة (آخر 4 أرقام للسجل)</label>
                <input
                  type="text"
                  dir="ltr"
                  defaultValue="4532 •••• •••• 4242"
                  onChange={(e) => setCardLast4(e.target.value.replace(/\D/g, '').slice(-4) || '4242')}
                  className="w-full rounded-lg border border-white/10 bg-[#111722] px-3 py-2 text-left text-xs text-white tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">المبلغ المتفق عليه</label>
                <div className="flex h-[34px] items-center justify-center rounded-lg bg-amber-500/15 text-sm font-bold text-amber-300 tabular-nums">
                  ${agreedPriceUsd} USD
                </div>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          <div className="flex flex-col gap-3 border-t border-white/10 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-xs text-slate-400">
              تسعيرة داخلية (سري للأدمن) · <span className="font-bold text-amber-400 tabular-nums">${agreedPriceUsd} USD</span>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {submitting ? (
                'جاري النشر وبناء المحل...'
              ) : (
                <>
                  <CreditCard className="h-4 w-4" />
                  اعتماد المحل وبناءه 3D
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
