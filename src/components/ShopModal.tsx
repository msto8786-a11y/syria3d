import React, { useState } from 'react';
import {
  Building2,
  Car,
  CreditCard,
  Gift,
  Home,
  MessageCircle,
  ShoppingBag,
  Sparkles,
  Store,
  X,
} from 'lucide-react';
import { getGovernorateById, type GovernorateId } from '../data/syriaData';
import { soundEngine } from '../utils/soundEffects';

interface ShopModalProps {
  isOpen: boolean;
  activeGovId: GovernorateId;
  userHandle?: string | null;
  adContactWhatsapp: string;
  adPackagePriceUsd: number;
  officialInstagram: string;
  onClose: () => void;
}

type ShopTab = 'house' | 'commercial' | 'exclusive';

interface ShopItem {
  id: string;
  tab: ShopTab;
  title: string;
  priceLabel: string;
  badge?: string;
  desc: string;
  icon: 'floors' | 'glow' | 'pool' | 'car' | 'store' | 'tower' | 'gift';
}

export const ShopModal: React.FC<ShopModalProps> = ({
  isOpen,
  activeGovId,
  userHandle,
  adContactWhatsapp,
  adPackagePriceUsd,
  officialInstagram,
  onClose,
}) => {
  const [tab, setTab] = useState<ShopTab>('house');
  if (!isOpen) return null;

  const gov = getGovernorateById(activeGovId);

  const items: ShopItem[] = [
    {
      id: 'floors-10',
      tab: 'house',
      title: 'رفع بيتك حتى 10 طوابق',
      priceLabel: 'بدءاً من $1 / طابق',
      badge: 'الأكثر طلباً',
      desc: 'حوّل بيتك إلى برج سكني بارز داخل حارتك مع لافتة مضيئة واضحة من كل الحي.',
      icon: 'floors',
    },
    {
      id: 'golden-glow',
      tab: 'house',
      title: 'قبة وإضاءة ذهبية VIP',
      priceLabel: '$7',
      desc: 'قبة ذهبية لامعة + إضاءة خارجية مميزة + شارة بيت VIP على لوحة المتصدرين.',
      icon: 'glow',
    },
    {
      id: 'pool-garden',
      tab: 'house',
      title: 'مسبح ونافورة + حديقة ياسمين',
      priceLabel: '$7',
      desc: 'أضف مسبحاً فيروزياً وحديقة ياسمين وسرو دمشقي أمام مدخل بيتك ثلاثي الأبعاد.',
      icon: 'pool',
    },
    {
      id: 'vip-car',
      tab: 'house',
      title: 'سيارة فخمة مركونة أمام بيتك',
      priceLabel: '$5',
      desc: 'سيارة فاخرة ثلاثية الأبعاد متوقفة بشكل دائم أمام باب بيتك.',
      icon: 'car',
    },
    {
      id: 'biz-venue',
      tab: 'commercial',
      title: 'إضافة مطعم / كافيه / متجر / فندق 3D',
      priceLabel: `$${adPackagePriceUsd}`,
      badge: 'إعلان حقيقي',
      desc: 'مبنى ثلاثي الأبعاد بشعارك وصورك، دخول داخلي 3D، وزر تواصل واتساب وإنستغرام مباشر.',
      icon: 'store',
    },
    {
      id: 'tower-sponsor',
      tab: 'exclusive',
      title: 'برج أو منطاد إعلاني باسمك',
      priceLabel: '$25',
      badge: 'أماكن محدودة',
      desc: 'برج تجاري أو منطاد إعلاني في المنطقة التجارية (بعيداً عن المعالم التاريخية السورية).',
      icon: 'tower',
    },
    {
      id: 'friend-gift',
      tab: 'exclusive',
      title: 'هدية لصديق + ظهور بريلز الحساب',
      priceLabel: '$10',
      desc: 'تطوير مميز لبيت صديقك مع رسالة إهداء وظهور خاص في ريلز وستوري حسابنا الرسمي.',
      icon: 'gift',
    },
  ];

  const visibleItems = items.filter((item) => item.tab === tab);

  const buildOrderWhatsappUrl = (item: ShopItem) => {
    const digits = adContactWhatsapp.replace(/[^\d]/g, '');
    const handlePart = userHandle ? `حسابي: ${userHandle}\n` : '';
    const text = `مرحباً فريق سوريا 3D (${officialInstagram}) 👋\nأرغب بطلب: ${item.title} (${item.priceLabel})\nالمحافظة: ${gov.name}\n${handlePart}طريقة الدفع المفضلة: (شام كاش / سيريتل كاش / MTN / بطاقة)`;
    return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
  };

  const renderIcon = (kind: ShopItem['icon']) => {
    switch (kind) {
      case 'floors':
        return <Home className="h-5 w-5 text-amber-400" />;
      case 'glow':
        return <Sparkles className="h-5 w-5 text-amber-300" />;
      case 'pool':
        return <Sparkles className="h-5 w-5 text-sky-400" />;
      case 'car':
        return <Car className="h-5 w-5 text-amber-400" />;
      case 'store':
        return <Store className="h-5 w-5 text-emerald-400" />;
      case 'tower':
        return <Building2 className="h-5 w-5 text-amber-400" />;
      case 'gift':
        return <Gift className="h-5 w-5 text-rose-400" />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      dir="rtl"
    >
      <div className="custom-scroll relative max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-amber-500/35 bg-[#121923] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-[#f5f2eb] shadow-2xl sm:rounded-2xl sm:p-6">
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
            <ShoppingBag className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-extrabold text-white">متجر وتطويرات سوريا 3D</h2>
            <p className="text-xs text-slate-400">
              طوّر بيتك أو أضف مشروعك التجاري · مع الحفاظ على المعالم التاريخية نظيفة
            </p>
          </div>
        </div>

        {/* Payment methods strip */}
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-400/25 bg-emerald-950/25 px-3.5 py-2.5 text-[11px] text-emerald-100">
          <CreditCard className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>
            الدفع متاح للداخل والخارج: <strong>شام كاش · سيريتل كاش · MTN كاش · زين كاش · بطاقة دولية</strong>
          </span>
        </div>

        {/* Tabs */}
        <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl bg-[#0e141d] p-1">
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              setTab('house');
            }}
            className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors ${
              tab === 'house' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            تطوير بيتك
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              setTab('commercial');
            }}
            className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors ${
              tab === 'commercial' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            إعلان محلك
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              setTab('exclusive');
            }}
            className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors ${
              tab === 'exclusive' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            معالم وهدايا
          </button>
        </div>

        {/* Items */}
        <div className="mt-4 space-y-3">
          {visibleItems.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-white/10 bg-[#161f2b] p-4 transition-colors hover:border-amber-400/40"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1f2b3b]">
                    {renderIcon(item.icon)}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="text-sm font-bold text-white">{item.title}</h3>
                      {item.badge && (
                        <span className="rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                          {item.badge}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-400">{item.desc}</p>
                  </div>
                </div>

                <div className="shrink-0 rounded-lg bg-amber-500/15 px-2.5 py-1 text-xs font-extrabold text-amber-300">
                  {item.priceLabel}
                </div>
              </div>

              <div className="mt-3 flex justify-end">
                <a
                  href={buildOrderWhatsappUrl(item)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-500 transition-colors"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>اطلب والتفعيل فوري عبر واتساب</span>
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
