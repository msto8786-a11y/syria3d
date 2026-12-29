import React from 'react';
import { Check, Sparkles, UserRound, X } from 'lucide-react';
import {
  AVATAR_CLOTHES_COLORS,
  AVATAR_OUTFIT_LABELS,
  AVATAR_SKIN_TONES,
  type AvatarConfig,
  type AvatarOutfit,
} from '../data/syriaData';
import { soundEngine } from '../utils/soundEffects';

interface AvatarCustomizerModalProps {
  isOpen: boolean;
  config: AvatarConfig;
  onChange: (next: AvatarConfig) => void;
  onClose: () => void;
}

const OUTFIT_LIST: { id: AvatarOutfit; desc: string }[] = [
  { id: 'traditional-male', desc: 'صدرية شامية وطربوش تراثي' },
  { id: 'casual-male', desc: 'سترة عصرية وبنطال داكن' },
  { id: 'hijab-female', desc: 'عباية أنيقة مع حجاب فاتح' },
  { id: 'casual-female', desc: 'إطلالة كاجوال عصرية' },
];

export const AvatarCustomizerModal: React.FC<AvatarCustomizerModalProps> = ({
  isOpen,
  config,
  onChange,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      dir="rtl"
    >
      <div className="custom-scroll relative max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-amber-500/35 bg-[#121923] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-[#f5f2eb] shadow-2xl sm:rounded-2xl sm:p-6">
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
            <UserRound className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-white">شكلك داخل سوريا 3D</h2>
            <p className="text-xs text-emerald-300">مجاني دائماً ويمكنك تغييره بأي وقت</p>
          </div>
        </div>

        {/* Live miniature preview badge */}
        <div className="mt-4 flex items-center justify-between rounded-xl border border-white/10 bg-[#0e141d] px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="relative flex h-12 w-12 items-center justify-center rounded-xl border border-white/15 bg-[#18212e]">
              <div
                className="h-5 w-5 rounded-md border border-black/20"
                style={{ backgroundColor: config.skinColor }}
              />
              <div
                className="absolute bottom-1.5 h-3.5 w-7 rounded-sm border border-black/20"
                style={{ backgroundColor: config.clothesColor }}
              />
            </div>
            <div>
              <div className="text-xs font-bold text-white">{AVATAR_OUTFIT_LABELS[config.outfit]}</div>
              <div className="mt-0.5 text-[11px] text-slate-400">يتحدّث شكلك ثلاثي الأبعاد فوراً داخل الحي</div>
            </div>
          </div>
          <Sparkles className="h-4 w-4 text-amber-400" />
        </div>

        {/* Outfit Selection */}
        <div className="mt-4">
          <div className="mb-2 text-xs font-bold text-slate-300">اختر اللباس</div>
          <div className="grid grid-cols-2 gap-2">
            {OUTFIT_LIST.map((item) => {
              const active = config.outfit === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playUiClick();
                    onChange({ ...config, outfit: item.id });
                  }}
                  className={`rounded-xl border p-3 text-right transition-all ${
                    active
                      ? 'border-amber-400 bg-amber-500/15 text-white shadow-md'
                      : 'border-white/10 bg-[#18212e] text-slate-300 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold">{AVATAR_OUTFIT_LABELS[item.id]}</span>
                    {active && <Check className="h-3.5 w-3.5 shrink-0 text-amber-400" />}
                  </div>
                  <div className="mt-1 text-[10px] text-slate-400">{item.desc}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Skin Tone */}
        <div className="mt-4">
          <div className="mb-2 text-xs font-bold text-slate-300">لون البشرة</div>
          <div className="grid grid-cols-4 gap-2">
            {AVATAR_SKIN_TONES.map((tone) => {
              const active = config.skinColor.toLowerCase() === tone.hex.toLowerCase();
              return (
                <button
                  key={tone.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playUiClick();
                    onChange({ ...config, skinColor: tone.hex });
                  }}
                  className={`flex flex-col items-center gap-1.5 rounded-xl border py-2.5 text-[11px] font-semibold transition-all ${
                    active
                      ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                      : 'border-white/10 bg-[#18212e] text-slate-300 hover:border-white/25'
                  }`}
                >
                  <span
                    className="h-6 w-6 rounded-full border border-white/25 shadow-inner"
                    style={{ backgroundColor: tone.hex }}
                  />
                  <span>{tone.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Clothes Color */}
        <div className="mt-4">
          <div className="mb-2 text-xs font-bold text-slate-300">لون الملابس</div>
          <div className="grid grid-cols-8 gap-2">
            {AVATAR_CLOTHES_COLORS.map((hex) => {
              const active = config.clothesColor.toLowerCase() === hex.toLowerCase();
              return (
                <button
                  key={hex}
                  type="button"
                  aria-label={`لون ${hex}`}
                  onClick={() => {
                    soundEngine.playUiClick();
                    onChange({ ...config, clothesColor: hex });
                  }}
                  className={`flex h-9 w-full items-center justify-center rounded-lg border-2 transition-transform active:scale-95 ${
                    active ? 'scale-105 border-amber-400 ring-2 ring-amber-400/40' : 'border-white/15'
                  }`}
                  style={{ backgroundColor: hex }}
                >
                  {active && (
                    <Check
                      className={`h-4 w-4 ${hex === '#f5f2eb' ? 'text-slate-900' : 'text-white'}`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            soundEngine.playSuccessChime();
            onClose();
          }}
          className="mt-5 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400 transition-colors"
        >
          <Check className="h-4 w-4" />
          حفظ الشكل والعودة للتجول
        </button>
      </div>
    </div>
  );
};
