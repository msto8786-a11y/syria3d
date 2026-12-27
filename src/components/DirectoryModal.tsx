import React, { useMemo, useState } from 'react';
import { Search, MapPin, Store, Home, X } from 'lucide-react';
import {
  CATEGORY_LABELS,
  getGovernorateById,
  getNeighborhoodById,
  GOVERNORATES,
  type BusinessRecord,
  type GovernorateId,
  type HouseRecord,
} from '../data/syriaData';

interface DirectoryModalProps {
  isOpen: boolean;
  initialTab: 'all' | 'businesses' | 'houses';
  houses: HouseRecord[];
  businesses: BusinessRecord[];
  adContactWhatsapp?: string;
  adPackagePriceUsd?: number;
  onClose: () => void;
  onJumpToEntity: (kind: 'house' | 'business', govId: GovernorateId, neighborhoodId: string, id: string) => void;
  onJumpToNeighborhood: (govId: GovernorateId, neighborhoodId: string) => void;
}

export const DirectoryModal: React.FC<DirectoryModalProps> = ({
  isOpen,
  initialTab,
  houses,
  businesses,
  adContactWhatsapp = '+963944112233',
  adPackagePriceUsd = 25,
  onClose,
  onJumpToEntity,
  onJumpToNeighborhood,
}) => {
  const [queryText, setQueryText] = useState('');
  const [tab, setTab] = useState<'all' | 'businesses' | 'houses'>(initialTab);
  const [govFilter, setGovFilter] = useState<GovernorateId | 'all'>('all');
  const [houseLimit, setHouseLimit] = useState(40);

  const filteredBusinesses = useMemo(() => {
    if (tab === 'houses') return [];
    return businesses.filter((b) => {
      if (govFilter !== 'all' && b.governorateId !== govFilter) return false;
      const q = queryText.trim().toLowerCase();
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.instagramHandle.toLowerCase().includes(q) ||
        b.description.toLowerCase().includes(q)
      );
    });
  }, [businesses, govFilter, queryText, tab]);

  const filteredHouses = useMemo(() => {
    if (tab === 'businesses') return [];
    return houses.filter((h) => {
      if (govFilter !== 'all' && h.governorateId !== govFilter) return false;
      const q = queryText.trim().toLowerCase();
      if (!q) return true;
      return h.instagramHandle.toLowerCase().includes(q) || (h.welcomeNote || '').toLowerCase().includes(q);
    });
  }, [houses, govFilter, queryText, tab]);

  if (!isOpen) return null;

  const waUrl = `https://wa.me/${adContactWhatsapp.replace(/[^\d]/g, '')}`;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 sm:items-center sm:p-4" dir="rtl">
      <div className="flex max-h-[92dvh] w-full max-w-3xl flex-col rounded-t-2xl border border-white/15 bg-[#121923] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-[#f5f2eb] shadow-2xl sm:rounded-2xl sm:p-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-white sm:text-xl">دليل سوريا التفاعلي · البحث والإعلانات</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              ابحث عن بيتك باسم حسابك أو تصفح المطاعم والكافيهات والمحلات عبر 8 محافظات و40 حياً.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#1a2330] text-slate-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs">
          <span className="text-amber-200">
            هل لديك مطعم أو متجر وتريد إضافته مقابل ${adPackagePriceUsd}؟ يتم الإدراج عبر الإدارة مباشرة.
          </span>
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[36px] inline-flex items-center rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-500"
          >
            تواصل مع الإدارة واتساب
          </a>
        </div>

        <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:gap-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="ابحث باسم حساب إنستغرام (@...) أو اسم المطعم/المتجر"
              value={queryText}
              onChange={(e) => {
                setQueryText(e.target.value);
                setHouseLimit(40);
              }}
              className="min-h-[44px] w-full rounded-lg border border-white/15 bg-[#1a2330] py-2.5 pr-10 pl-3 text-base text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none sm:text-sm"
            />
          </div>

          <select
            value={govFilter}
            onChange={(e) => {
              setGovFilter(e.target.value as GovernorateId | 'all');
              setHouseLimit(40);
            }}
            className="min-h-[44px] rounded-lg border border-white/15 bg-[#1a2330] px-3 py-2.5 text-base text-white focus:border-amber-400 focus:outline-none sm:text-sm"
          >
            <option value="all">كل المحافظات (8)</option>
            {GOVERNORATES.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-3 flex items-center gap-1 overflow-x-auto rounded-lg bg-[#1a2330] p-1">
          {[
            { id: 'all', label: `الكل (${businesses.length + houses.length})` },
            { id: 'businesses', label: `المشاريع والإعلانات (${businesses.length})` },
            { id: 'houses', label: `بيوت المتابعين (${houses.length})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as 'all' | 'businesses' | 'houses')}
              className={`min-h-[38px] flex-1 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === item.id ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="custom-scroll mt-4 flex-1 space-y-2.5 overflow-y-auto pl-1">
          {filteredBusinesses.map((biz) => {
            const gov = getGovernorateById(biz.governorateId);
            const hood = getNeighborhoodById(biz.governorateId, biz.neighborhoodId);
            return (
              <button
                key={biz.id}
                type="button"
                onClick={() => {
                  onJumpToEntity('business', biz.governorateId, biz.neighborhoodId, biz.id);
                  onClose();
                }}
                className="flex w-full items-center justify-between gap-4 rounded-xl border border-amber-500/25 bg-[#18212e] p-3.5 text-right hover:border-amber-400 transition-colors"
              >
                <div className="flex items-center gap-3">
                  {biz.logoDataUrl ? (
                    <img
                      src={biz.logoDataUrl}
                      alt={biz.name}
                      referrerPolicy="no-referrer"
                      className="h-12 w-12 shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <div
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg text-slate-950"
                      style={{ backgroundColor: biz.accentColor }}
                    >
                      <Store className="h-5 w-5" />
                    </div>
                  )}
                  <div>
                    <div className="text-xs text-amber-400">
                      {CATEGORY_LABELS[biz.category]} · {gov.name} · حي {hood.name}
                    </div>
                    <div className="font-display text-base font-bold text-white">{biz.name}</div>
                    <div className="text-xs text-slate-400 line-clamp-1">{biz.description}</div>
                  </div>
                </div>
                <span className="shrink-0 text-xs font-bold text-amber-400">زيارة 3D ←</span>
              </button>
            );
          })}

          {filteredHouses.slice(0, houseLimit).map((house) => {
            const gov = getGovernorateById(house.governorateId);
            const hood = getNeighborhoodById(house.governorateId, house.neighborhoodId);
            return (
              <button
                key={house.id}
                type="button"
                onClick={() => {
                  onJumpToEntity('house', house.governorateId, house.neighborhoodId, house.id);
                  onClose();
                }}
                className="flex w-full items-center justify-between gap-4 rounded-xl border border-white/10 bg-[#171f2b] p-3.5 text-right hover:border-amber-400/60 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/5 text-amber-400">
                    <Home className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">
                      {gov.name} · حي {hood.name} · {house.floors} طوابق
                    </div>
                    <div className="font-display text-sm font-bold text-white" dir="ltr">
                      {house.instagramHandle}
                    </div>
                  </div>
                </div>
                <span className="shrink-0 text-xs font-semibold text-slate-300">انتقال للبيت ←</span>
              </button>
            );
          })}

          {filteredHouses.length > houseLimit && (
            <button
              type="button"
              onClick={() => setHouseLimit((n) => n + 50)}
              className="w-full rounded-xl border border-amber-400/35 bg-amber-500/10 py-3 text-xs font-bold text-amber-300 hover:bg-amber-500/20"
            >
              عرض المزيد من البيوت ({filteredHouses.length - houseLimit} متبقي)
            </button>
          )}

          {filteredBusinesses.length === 0 && filteredHouses.length === 0 && (
            <div className="rounded-xl border border-white/10 bg-[#171f2b] p-8 text-center space-y-2">
              <Store className="mx-auto h-8 w-8 text-amber-400/60" />
              <p className="text-sm font-semibold text-slate-200">الدليل جاهز لاستقبال المشاريع والبيوت الحقيقية</p>
              <p className="text-xs text-slate-400">
                كن أول من يوثّق بيته في الحارات السورية أو سجّل مشروعك التجاري في سوريا 3D!
              </p>
              {govFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => {
                    const g = getGovernorateById(govFilter);
                    onJumpToNeighborhood(g.id, g.neighborhoods[0].id);
                    onClose();
                  }}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
                >
                  <MapPin className="h-3.5 w-3.5" />
                  تصفح محافظة {getGovernorateById(govFilter).name}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
