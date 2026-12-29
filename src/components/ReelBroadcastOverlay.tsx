import React from 'react';
import type { ReelBeatSpec, ReelPresetId, ReelTimelineSpec } from '../data/syriaData';

interface ReelBroadcastOverlayProps {
  currentTime: number;
  timeline: ReelTimelineSpec;
  nocap?: boolean;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeOutCubic(u: number): number {
  const x = clamp01(u);
  return 1 - Math.pow(1 - x, 3);
}

function easeOutBack(u: number): number {
  const x = clamp01(u);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function renderIsolatedText(text: string, highlight?: string): React.ReactNode {
  const tokenRegex = /(@[A-Za-z0-9._-]+|[A-Za-z0-9][A-Za-z0-9._:+%-]*[A-Za-z0-9]|[0-9]+)/g;
  const renderPart = (segment: string, keyPrefix: string) => {
    const parts = segment.split(tokenRegex);
    return parts.map((part, idx) => {
      if (!part) return null;
      if (tokenRegex.test(part)) {
        tokenRegex.lastIndex = 0;
        return (
          <span
            key={`${keyPrefix}-${idx}`}
            dir="ltr"
            style={{ direction: 'ltr', unicodeBidi: 'isolate', display: 'inline-block' }}
          >
            {part}
          </span>
        );
      }
      tokenRegex.lastIndex = 0;
      return <React.Fragment key={`${keyPrefix}-${idx}`}>{part}</React.Fragment>;
    });
  };

  if (!highlight || !text.includes(highlight)) {
    return renderPart(text, 'plain');
  }
  const idx = text.indexOf(highlight);
  const before = text.slice(0, idx);
  const after = text.slice(idx + highlight.length);
  return (
    <>
      {before ? renderPart(before, 'pre') : null}
      <span style={{ color: '#ffd36b' }}>{renderPart(highlight, 'hi')}</span>
      {after ? renderPart(after, 'post') : null}
    </>
  );
}

export function buildDefaultReelTimeline(params: {
  preset: ReelPresetId;
  duration: number;
  officialHandle: string;
  leadingGovName: string;
  runnerUpGovName: string;
  activeGovName: string;
  neighborhoodName: string;
  totalHouses: number;
  totalSoldiers: number;
  focusHandle?: string | null;
  breaking?: boolean;
}): ReelTimelineSpec {
  const dur = Math.max(8, Math.min(45, params.duration || 22));
  const cleanIg = params.officialHandle.replace(/^@+/, '').trim() || 'Syria3d.sy';
  const s = (ratio: number) => Number((dur * ratio).toFixed(3));
  const houseTarget = Math.max(1, params.totalHouses);
  const soldierTarget = Math.max(1, params.totalSoldiers);
  const endCardStart = dur >= 15 ? Number((dur - 3.2).toFixed(3)) : undefined;

  if (params.preset === 'battle-arena') {
    const beats: ReelBeatSpec[] = [
      {
        start: 0,
        end: s(0.16),
        bigWord: params.breaking ? 'خبر عاجل 🔥' : 'مين الأول؟',
        breaking: params.breaking,
      },
      {
        start: s(0.16),
        end: s(0.36),
        caption: `معركة المحافظات السورية شغّالة هلق — ${params.leadingGovName} بالصدارة!`,
        highlight: params.leadingGovName,
        breaking: Boolean(params.breaking),
      },
      {
        start: s(0.36),
        end: s(0.60),
        caption: `كل تعليق باسم محافظتك بينزّل جندي جديد فوق الخريطة!`,
        highlight: 'جندي جديد',
        counterLabel: 'جنود المعركة اليوم',
        counterFrom: 0,
        counterTo: soldierTarget,
        counterSuffix: 'جندي',
      },
      {
        start: s(0.60),
        end: s(0.76),
        caption: `${params.runnerUpGovName} قريبة تقلب النتيجة قبل نص الليل!`,
        highlight: params.runnerUpGovName,
      },
      {
        start: s(0.76),
        end: endCardStart ?? dur,
        caption: `تابع @${cleanIg} واكتب اسم محافظتك بالتعليقات لينبني بيتك 3D مجاناً`,
        highlight: `@${cleanIg}`,
      },
    ];
    return {
      duration: dur,
      officialHandle: `@${cleanIg}`,
      badgeText: `⚔️ معركة المحافظات · @${cleanIg}`,
      ctaText: `علّق باسم محافظتك لتنزّل جندي وتاخد بيتك 3D`,
      endCardStart,
      endCardHeadline: 'أي محافظة بتاخد التاج اليوم؟',
      endCardSubline: `اكتب محافظتك بالتعليقات · الرابط بالبايو`,
      beats,
    };
  }

  if (params.preset === 'house-spotlight') {
    const handleDisplay = params.focusHandle
      ? `@${params.focusHandle.replace(/^@+/, '')}`
      : `@${cleanIg}`;
    const beats: ReelBeatSpec[] = [
      {
        start: 0,
        end: s(0.18),
        bigWord: 'بيتك جاهز! 🏠',
      },
      {
        start: s(0.18),
        end: s(0.45),
        caption: `بنينا بيت ${handleDisplay} بحي ${params.neighborhoodName} في ${params.activeGovName}`,
        highlight: handleDisplay,
      },
      {
        start: s(0.45),
        end: s(0.72),
        caption: `فوت ع الرابط بالبايو ودوّر ع يوزرك بدون تسجيل Google!`,
        highlight: 'بدون تسجيل Google',
        counterLabel: 'بيوت سوريتنا 3D',
        counterFrom: Math.max(0, houseTarget - 15),
        counterTo: houseTarget,
        counterSuffix: 'بيت',
      },
      {
        start: s(0.72),
        end: endCardStart ?? dur,
        caption: `بدك بيتك بالريل الجاي؟ تابع @${cleanIg} وعلّق باسم محافظتك!`,
        highlight: `@${cleanIg}`,
      },
    ];
    return {
      duration: dur,
      officialHandle: `@${cleanIg}`,
      badgeText: `🏠 سوريتنا 3D · ${params.activeGovName}`,
      ctaText: `فوت دوّر ع بيتك بالرابط بالبايو`,
      endCardStart,
      endCardHeadline: 'بيت مين نصوّر بكرا؟',
      endCardSubline: `تابع @${cleanIg} وعلّق بيوزرك ومحافظتك`,
      beats,
    };
  }

  if (params.preset === 'growth-story') {
    const beats: ReelBeatSpec[] = [
      {
        start: 0,
        end: s(0.15),
        bigWord: 'شوف الحارة! ✨',
      },
      {
        start: s(0.15),
        end: s(0.32),
        caption: `من شارع فاضي لحارة سورية عامرة ببيوت المتابعين في ${params.activeGovName}`,
        highlight: params.activeGovName,
      },
      {
        start: s(0.32),
        end: s(0.56),
        caption: `عم تكبر حارات سوريا 3D كل ساعة مع تعليقاتكم`,
        highlight: 'سوريا 3D',
        counterLabel: 'إجمالي البيوت المبنية',
        counterFrom: 0,
        counterTo: houseTarget,
        counterSuffix: 'بيت',
      },
      {
        start: s(0.56),
        end: s(0.73),
        caption: `شوف أسماء الجيران ع أبواب البيوت — يمكن بيتك بينهم!`,
        highlight: 'أسماء الجيران',
      },
      {
        start: s(0.73),
        end: endCardStart ?? dur,
        caption: `تابع @${cleanIg} وعلّق باسم محافظتك، والرابط بالبايو لتفوت ع بيتك`,
        highlight: `@${cleanIg}`,
      },
    ];
    return {
      duration: dur,
      officialHandle: `@${cleanIg}`,
      badgeText: `✨ سوريتنا 3D · حي ${params.neighborhoodName}`,
      ctaText: `علّق باسم محافظتك ليطلع بيتك بالخريطة`,
      endCardStart,
      endCardHeadline: 'أي حي سوري نكبره بكرا؟',
      endCardSubline: `اكتب اسم حيك ومحافظتك بالتعليقات`,
      beats,
    };
  }

  // neighborhood-tour
  const beats: ReelBeatSpec[] = [
    {
      start: 0,
      end: s(0.18),
      bigWord: `${params.activeGovName} 3D ✨`,
    },
    {
      start: s(0.18),
      end: s(0.45),
      caption: `جولة داخل حي ${params.neighborhoodName} — شوف الشوارع والبيوت عن قريب`,
      highlight: params.neighborhoodName,
    },
    {
      start: s(0.45),
      end: s(0.74),
      caption: `فيك تتجول بالحي وتفوت ع بيتك وتسلّم ع جيرانك مجاناً`,
      highlight: 'تسلّم ع جيرانك',
      counterLabel: 'بيوت سوريتنا 3D',
      counterFrom: 0,
      counterTo: houseTarget,
      counterSuffix: 'بيت',
    },
    {
      start: s(0.74),
      end: endCardStart ?? dur,
      caption: `تابع @${cleanIg} واكتب محافظتك بالتعليقات لينبني بيتك هون!`,
      highlight: `@${cleanIg}`,
    },
  ];
  return {
    duration: dur,
    officialHandle: `@${cleanIg}`,
    badgeText: `🗺️ جولة ${params.activeGovName} · @${cleanIg}`,
    ctaText: `الرابط بالبايو · فوت تجوّل بحارتك 3D`,
    endCardStart,
    endCardHeadline: 'أي محافظة نزور بالجولة الجاية؟',
    endCardSubline: `اكتب اسم محافظتك بالتعليقات · @${cleanIg}`,
    beats,
  };
}

/**
 * Pure deterministic Instagram 9:16 Safe-Zone Broadcast Overlay.
 * Strictly avoids CSS transitions so frame-by-frame window.seek(t) rendering is 100% crisp.
 * Safe area follows syria3d-code-reels: left/right 140px (12.96%), top 250px (13.02%), bottom 420px (21.88%).
 */
export const ReelBroadcastOverlay: React.FC<ReelBroadcastOverlayProps> = ({
  currentTime,
  timeline,
  nocap = false,
}) => {
  if (nocap) return null;

  const t = Math.max(0, currentTime);
  const endStart = timeline.endCardStart;
  const inEndCard = endStart !== undefined && t >= endStart;
  const endFade = inEndCard && endStart !== undefined ? clamp01((t - endStart) / 0.28) : 0;

  const activeBeat =
    !inEndCard
      ? timeline.beats.find((b) => t >= b.start && t < b.end) ??
        (t >= timeline.duration ? timeline.beats[timeline.beats.length - 1] : null)
      : null;

  const beatElapsed = activeBeat ? Math.max(0, t - activeBeat.start) : 0;
  const beatRemaining = activeBeat ? Math.max(0, activeBeat.end - t) : 0;

  // Big word animation: visible immediately at t=0 on Beat 1 (bright Frame 0 hook!), 0.30s backOut in on later beats
  const hasBigWord = Boolean(activeBeat?.bigWord);
  const isFirstBeat = Boolean(activeBeat && activeBeat.start <= 0.001);
  const bigIn = hasBigWord ? (isFirstBeat ? 0.94 + 0.06 * easeOutBack(beatElapsed / 0.28) : easeOutBack(beatElapsed / 0.3)) : 0;
  const bigOut = hasBigWord ? clamp01(beatRemaining / 0.2) : 0;
  const bigAlpha = hasBigWord ? (isFirstBeat ? bigOut : clamp01(beatElapsed / 0.14) * bigOut) : 0;
  const bigScale = hasBigWord ? (isFirstBeat ? bigIn : 0.72 + 0.28 * bigIn) : 1;

  // Caption pill animation (hidden while #big is active)
  const hasCaption = Boolean(!hasBigWord && activeBeat?.caption);
  const capIn = hasCaption ? easeOutCubic(beatElapsed / 0.22) : 0;
  const capOut = hasCaption ? clamp01(beatRemaining / 0.16) : 0;
  const capAlpha = hasCaption ? capIn * capOut : 0;
  const capScale = hasCaption ? 0.93 + 0.07 * capIn : 1;

  // Animated easeOut ticking counter (#cnt)
  const hasCounter = Boolean(activeBeat && typeof activeBeat.counterTo === 'number');
  let counterDisplay = 0;
  let counterAlpha = 0;
  if (hasCounter && activeBeat && typeof activeBeat.counterTo === 'number') {
    const fromVal = activeBeat.counterFrom ?? 0;
    const toVal = activeBeat.counterTo;
    const span = Math.max(0.6, Math.min(1.85, (activeBeat.end - activeBeat.start) * 0.72));
    const u = easeOutCubic(beatElapsed / span);
    counterDisplay = Math.round(fromVal + (toVal - fromVal) * u);
    counterAlpha = clamp01(beatElapsed / 0.2) * clamp01(beatRemaining / 0.18);
  }

  return (
    <div
      dir="rtl"
      className="pointer-events-none fixed inset-0 z-30 overflow-hidden select-none"
      style={{ fontFamily: "'Cairo', 'Tajawal', sans-serif" }}
    >
      {/* Subtle top/bottom vignette for crisp text readability without darkening Frame 0 */}
      {!inEndCard && (
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(12,16,24,0.22) 0%, rgba(12,16,24,0) 24%, rgba(12,16,24,0) 70%, rgba(12,16,24,0.34) 100%)',
          }}
        />
      )}

      {/* Instagram Safe Area Container: left/right 12.96% (140px), top 13.02% (250px), bottom 21.88% (420px) */}
      {!inEndCard && (
        <div
          className="absolute flex flex-col items-center justify-between text-center"
          style={{
            left: '12.96%',
            right: '12.96%',
            top: '13.02%',
            bottom: '21.88%',
          }}
        >
          {/* Top Brand Pill */}
          <div
            style={{
              backgroundColor: 'rgba(20, 17, 14, 0.82)',
              border: '3px solid rgba(211, 155, 52, 0.85)',
              color: '#ffd36b',
              borderRadius: '999px',
              padding: '10px 28px',
              fontSize: 'clamp(13px, 2.7vw, 30px)',
              fontWeight: 800,
              boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
            }}
          >
            {renderIsolatedText(timeline.badgeText || `سوريتنا 3D · ${timeline.officialHandle || '@Syria3d.sy'}`)}
          </div>

          {/* Center Kinetic Layer: Either Big Hook Word (#big) OR Caption Pill (.cap) */}
          <div className="flex w-full flex-col items-center justify-center my-auto">
            {hasBigWord && activeBeat?.bigWord && (
              <div
                id="big"
                style={{
                  opacity: bigAlpha,
                  transform: `scale(${bigScale.toFixed(4)})`,
                  color: '#fff7e6',
                  fontSize:
                    activeBeat.bigWord.length > 12
                      ? 'clamp(34px, 9.6vw, 114px)'
                      : 'clamp(42px, 12.8vw, 148px)',
                  fontWeight: 900,
                  lineHeight: 1.12,
                  textShadow: activeBeat.breaking
                    ? '0 7px 0 rgba(216,30,30,0.95), 0 18px 40px rgba(0,0,0,0.75)'
                    : '0 7px 0 rgba(211,155,52,0.92), 0 18px 40px rgba(0,0,0,0.72)',
                  padding: '0 12px',
                }}
              >
                {renderIsolatedText(activeBeat.bigWord)}
              </div>
            )}

            {hasCaption && activeBeat?.caption && (
              <div
                className="cap"
                style={{
                  opacity: capAlpha,
                  transform: `scale(${capScale.toFixed(4)})`,
                  backgroundColor: activeBeat.breaking
                    ? 'rgba(216, 30, 30, 0.94)'
                    : 'rgba(26, 20, 16, 0.88)',
                  border: activeBeat.breaking
                    ? '4px solid rgba(255, 224, 130, 0.95)'
                    : '3px solid rgba(211, 155, 52, 0.65)',
                  color: '#fff7e6',
                  borderRadius: '28px',
                  padding: '22px 34px',
                  maxWidth: '100%',
                  fontSize: 'clamp(22px, 5.6vw, 62px)',
                  fontWeight: 800,
                  lineHeight: 1.32,
                  boxShadow: '0 16px 40px rgba(0,0,0,0.58)',
                }}
              >
                {renderIsolatedText(activeBeat.caption, activeBeat.highlight)}
              </div>
            )}
          </div>

          {/* Bottom Safe-Zone Counter (#cnt) or subtle CTA */}
          <div className="flex flex-col items-center gap-3 w-full">
            {hasCounter && activeBeat ? (
              <div
                id="cnt"
                style={{
                  opacity: counterAlpha,
                  backgroundColor: '#fffaf0',
                  border: '4px solid #d39b34',
                  color: '#23180f',
                  borderRadius: '26px',
                  padding: '14px 36px',
                  boxShadow: '0 14px 34px rgba(0,0,0,0.5)',
                  display: 'inline-flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '2px',
                }}
              >
                {activeBeat.counterLabel && (
                  <span
                    style={{
                      fontSize: 'clamp(12px, 2.5vw, 26px)',
                      fontWeight: 800,
                      color: '#8a5a14',
                    }}
                  >
                    {activeBeat.counterLabel}
                  </span>
                )}
                <div
                  style={{
                    fontSize: 'clamp(28px, 6.8vw, 74px)',
                    fontWeight: 900,
                    lineHeight: 1.05,
                    fontVariantNumeric: 'tabular-nums',
                    display: 'inline-flex',
                    alignItems: 'baseline',
                    gap: '12px',
                  }}
                >
                  <span dir="ltr" style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                    {counterDisplay.toLocaleString('en-US')}
                  </span>
                  {activeBeat.counterSuffix && (
                    <span style={{ fontSize: '0.52em', fontWeight: 800, color: '#6b4610' }}>
                      {activeBeat.counterSuffix}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              timeline.ctaText && (
                <div
                  style={{
                    backgroundColor: 'rgba(20, 17, 14, 0.80)',
                    border: '2px solid rgba(255, 211, 107, 0.55)',
                    color: '#fff7e6',
                    borderRadius: '20px',
                    padding: '12px 26px',
                    fontSize: 'clamp(13px, 2.9vw, 32px)',
                    fontWeight: 800,
                    boxShadow: '0 10px 26px rgba(0,0,0,0.45)',
                  }}
                >
                  {renderIsolatedText(timeline.ctaText)}
                </div>
              )
            )}
          </div>
        </div>
      )}

      {/* Branded Warm End Card (solid #faf1e0 with safe-zone centered question & handle) */}
      {inEndCard && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center text-center"
          style={{
            backgroundColor: `rgba(250, 241, 224, ${endFade.toFixed(4)})`,
            opacity: endFade,
            paddingLeft: '12.96%',
            paddingRight: '12.96%',
            paddingTop: '13.02%',
            paddingBottom: '21.88%',
          }}
        >
          <div
            style={{
              backgroundColor: '#2b2118',
              color: '#ffd36b',
              borderRadius: '999px',
              padding: '12px 34px',
              fontSize: 'clamp(16px, 3.4vw, 38px)',
              fontWeight: 900,
              marginBottom: '34px',
              direction: 'ltr',
              unicodeBidi: 'isolate',
            }}
          >
            {timeline.officialHandle || '@Syria3d.sy'}
          </div>
          <div
            style={{
              color: '#23180f',
              fontSize: 'clamp(34px, 8.6vw, 96px)',
              fontWeight: 900,
              lineHeight: 1.2,
              marginBottom: '28px',
            }}
          >
            {renderIsolatedText(timeline.endCardHeadline || 'أي محافظة بتاخد التاج اليوم؟')}
          </div>
          <div
            style={{
              backgroundColor: '#d39b34',
              color: '#1c140c',
              borderRadius: '22px',
              padding: '16px 34px',
              fontSize: 'clamp(16px, 3.6vw, 40px)',
              fontWeight: 900,
              boxShadow: '0 10px 26px rgba(138,90,20,0.28)',
            }}
          >
            {renderIsolatedText(timeline.endCardSubline || 'علّق باسم محافظتك · الرابط بالبايو')}
          </div>
        </div>
      )}
    </div>
  );
};
