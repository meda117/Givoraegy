'use client';
import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Flame, Clock, Tag, ArrowRight } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Locale } from '@/types';

export interface AnnouncementBarConfig {
  isVisible: boolean;
  mode: 'fixed' | 'ticker' | 'slider' | 'countdown';
  boldText: { ar: string; en: string };
  subText: { ar: string; en: string };
  badge?: { ar: string; en: string };
  link?: string;
  countdownEndDate?: string;
  messages?: { ar: string; en: string }[];
}

export const STALE_ANNOUNCEMENT_DEFAULTS = {
  boldAr: new Set(['عروض جيفورا المميزة', 'عروض الموسم الحصرية']),
  boldEn: new Set(['Givora Special Offers', 'Season Special Offer']),
  subAr: new Set([
    'توصيل سريع وآمن لكل محافظات مصر وتغليف شيك يوصلك لحد باب البيت',
    'شحن مجاني لكافة محافظات مصر للطلبات فوق 1000 ج.م',
  ]),
  subEn: new Set([
    'Fast nationwide delivery across Egypt with stylish, protective packaging',
    'Free shipping across Egypt on orders over 1000 EGP',
  ]),
  badgeAr: new Set(['عروض جيفورا', 'لفترة محدودة']),
  badgeEn: new Set(['Givora Specials', 'Limited Time']),
};

const ARABIC_CHAR_REGEX = /[\u0600-\u06FF]/;

const DEFAULT_CONFIG: AnnouncementBarConfig = {
  isVisible: true,
  mode: 'countdown',
  boldText: {
    ar: 'عروض جيفورا المميزة',
    en: 'Givora Special Offers',
  },
  subText: {
    ar: 'توصيل سريع وآمن لكل محافظات مصر وتغليف شيك يوصلك لحد باب البيت',
    en: 'Fast nationwide delivery across Egypt with stylish, protective packaging',
  },
  badge: {
    ar: 'عروض جيفورا',
    en: 'Givora Specials',
  },
  link: '/trending-gifts',
  countdownEndDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
  messages: [
    {
      ar: 'شحن سريع وآمن لكل محافظات ومراكز مصر لحد باب البيت',
      en: 'Fast, secure shipping across all Egyptian governorates',
    },
    {
      ar: 'تشكيلة واسعة ومتجددة من أجدد المنتجات التريندي وبوكسات الهدايا في مكان واحد',
      en: 'A wide selection of the latest trendy products & gift boxes in one store',
    },
    {
      ar: 'جودة مضمونة وتغليف شيك مع إمكانية الدفع عند الاستلام أو إنستاباي',
      en: 'Guaranteed quality, stylish packaging & flexible payment options',
    },
  ],
};

function needsEnglishTranslation(
  ar: string | undefined,
  en: string | undefined,
  staleArSet?: Set<string>,
  staleEnSet?: Set<string>
): boolean {
  const cleanAr = (ar || '').trim();
  const cleanEn = (en || '').trim();
  if (!cleanAr) return false;
  if (!cleanEn) return true;
  if (ARABIC_CHAR_REGEX.test(cleanEn)) return true;
  if (staleArSet && staleEnSet && !staleArSet.has(cleanAr) && staleEnSet.has(cleanEn)) {
    return true;
  }
  return false;
}

export function AnnouncementBar({
  initialConfig,
}: {
  initialConfig?: AnnouncementBarConfig | null;
}) {
  const pathname = usePathname();
  const locale: Locale = pathname.startsWith('/en') ? 'en' : 'ar';
  const isAr = locale === 'ar';

  const [config, setConfig] = useState<AnnouncementBarConfig | null>(
    initialConfig ? { ...DEFAULT_CONFIG, ...initialConfig } : null
  );
  const [autoEnMap, setAutoEnMap] = useState<Record<string, string>>({});
  const [currentSlideIndex, setCurrentSlideIndex] = useState(0);
  const [timeLeft, setTimeLeft] = useState<{ hours: string; minutes: string; seconds: string }>({
    hours: '24',
    minutes: '00',
    seconds: '00',
  });

  // Only fetch once if SSR didn't already provide initialConfig (zero persistent WebChannel streams!)
  useEffect(() => {
    if (initialConfig) return;
    let cancelled = false;
    getDoc(doc(db, 'website_settings', 'announcement_bar'))
      .then((snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          const data = snap.data() as Partial<AnnouncementBarConfig>;
          setConfig({
            ...DEFAULT_CONFIG,
            ...data,
          });
        } else {
          setConfig(DEFAULT_CONFIG);
        }
      })
      .catch((err) => {
        console.warn('Failed to fetch announcement bar config:', err);
        if (!cancelled) setConfig((prev) => prev || DEFAULT_CONFIG);
      });

    return () => {
      cancelled = true;
    };
  }, [initialConfig]);

  // Auto-translate any stale-default or untranslated English fields when viewing in English
  useEffect(() => {
    if (isAr || !config || !config.isVisible) return;

    const toTranslate = new Set<string>();
    if (
      needsEnglishTranslation(
        config.boldText?.ar,
        config.boldText?.en,
        STALE_ANNOUNCEMENT_DEFAULTS.boldAr,
        STALE_ANNOUNCEMENT_DEFAULTS.boldEn
      )
    ) {
      toTranslate.add(config.boldText.ar.trim());
    }
    if (
      needsEnglishTranslation(
        config.subText?.ar,
        config.subText?.en,
        STALE_ANNOUNCEMENT_DEFAULTS.subAr,
        STALE_ANNOUNCEMENT_DEFAULTS.subEn
      )
    ) {
      toTranslate.add(config.subText.ar.trim());
    }
    if (
      needsEnglishTranslation(
        config.badge?.ar,
        config.badge?.en,
        STALE_ANNOUNCEMENT_DEFAULTS.badgeAr,
        STALE_ANNOUNCEMENT_DEFAULTS.badgeEn
      )
    ) {
      toTranslate.add(config.badge!.ar.trim());
    }
    if (Array.isArray(config.messages)) {
      for (const m of config.messages) {
        if (needsEnglishTranslation(m?.ar, m?.en)) {
          toTranslate.add(m.ar.trim());
        }
      }
    }

    if (toTranslate.size === 0) return;

    let cancelled = false;
    const cachedUpdates: Record<string, string> = {};
    const pending: string[] = [];

    for (const arText of toTranslate) {
      if (autoEnMap[arText]) continue;
      const cacheKey = `givora_ann_en_v1:${arText}`;
      try {
        const cached = sessionStorage.getItem(cacheKey);
        if (cached) {
          cachedUpdates[arText] = cached;
          continue;
        }
      } catch {}
      pending.push(arText);
    }

    if (Object.keys(cachedUpdates).length > 0) {
      setAutoEnMap((prev) => ({ ...prev, ...cachedUpdates }));
    }

    if (pending.length === 0) return;

    Promise.all(
      pending.map(async (arText) => {
        try {
          const res = await fetch('/api/translate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: arText, from: 'ar', to: 'en' }),
          });
          if (!res.ok) return [arText, ''] as const;
          const json = await res.json();
          const translated = typeof json?.translatedText === 'string' ? json.translatedText.trim() : '';
          if (translated) {
            try {
              sessionStorage.setItem(`givora_ann_en_v1:${arText}`, translated);
            } catch {}
          }
          return [arText, translated] as const;
        } catch {
          return [arText, ''] as const;
        }
      })
    ).then((pairs) => {
      if (cancelled) return;
      const updates: Record<string, string> = {};
      for (const [arText, enText] of pairs) {
        if (enText) updates[arText] = enText;
      }
      if (Object.keys(updates).length > 0) {
        setAutoEnMap((prev) => ({ ...prev, ...updates }));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isAr, config, autoEnMap]);

  const messages = useMemo(() => {
    if (!config) return DEFAULT_CONFIG.messages!;
    return config.messages && config.messages.length > 0 ? config.messages : DEFAULT_CONFIG.messages!;
  }, [config]);

  // Slider mode rotation
  useEffect(() => {
    if (!config || config.mode !== 'slider') return;
    if (messages.length <= 1) return;

    const interval = setInterval(() => {
      setCurrentSlideIndex((prev) => (prev + 1) % messages.length);
    }, 4500);

    return () => clearInterval(interval);
  }, [config?.mode, messages]);

  // Countdown timer clock
  useEffect(() => {
    if (!config || config.mode !== 'countdown') return;

    const target = config.countdownEndDate
      ? new Date(config.countdownEndDate).getTime()
      : Date.now() + 24 * 60 * 60 * 1000;

    const updateTimer = () => {
      const now = Date.now();
      const diff = Math.max(0, target - now);

      const hours = Math.floor(diff / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diff % (1000 * 60)) / 1000);

      setTimeLeft({
        hours: String(hours).padStart(2, '0'),
        minutes: String(minutes).padStart(2, '0'),
        seconds: String(seconds).padStart(2, '0'),
      });
    };

    updateTimer();
    const timerInterval = setInterval(updateTimer, 1000);
    return () => clearInterval(timerInterval);
  }, [config?.mode, config?.countdownEndDate]);

  if (!config || !config.isVisible) return null;

  const resolveField = (
    field: { ar?: string; en?: string } | undefined,
    staleArSet?: Set<string>,
    staleEnSet?: Set<string>
  ): string => {
    const arText = (field?.ar || '').trim();
    const enText = (field?.en || '').trim();
    if (isAr) return arText || enText;
    if (needsEnglishTranslation(arText, enText, staleArSet, staleEnSet)) {
      return autoEnMap[arText] || arText;
    }
    return enText || arText;
  };

  const badgeText = resolveField(
    config.badge,
    STALE_ANNOUNCEMENT_DEFAULTS.badgeAr,
    STALE_ANNOUNCEMENT_DEFAULTS.badgeEn
  );
  const boldText = resolveField(
    config.boldText,
    STALE_ANNOUNCEMENT_DEFAULTS.boldAr,
    STALE_ANNOUNCEMENT_DEFAULTS.boldEn
  );
  const subText = resolveField(
    config.subText,
    STALE_ANNOUNCEMENT_DEFAULTS.subAr,
    STALE_ANNOUNCEMENT_DEFAULTS.subEn
  );

  // Build ticker segments cleanly without injecting stale unrelated default messages
  const tickerItems: string[] = [];
  const primaryLine = [boldText, subText].filter(Boolean).join(' — ');
  if (primaryLine) tickerItems.push(primaryLine);
  if (Array.isArray(config.messages)) {
    for (const m of config.messages) {
      const txt = resolveField(m);
      if (txt && txt !== primaryLine && !tickerItems.includes(txt)) {
        tickerItems.push(txt);
      }
    }
  }
  const activeSlideText = resolveField(messages[currentSlideIndex] || messages[0]);

  return (
    <aside
      aria-label={isAr ? 'شريط الإعلانات' : 'Announcement'}
      className="bg-neutral-950 text-white dark:bg-black dark:text-neutral-100 py-2 sm:py-2.5 px-4 relative border-b border-neutral-800 z-50 text-xs select-none shadow-xs"
    >
      <div className="max-w-7xl mx-auto flex items-center justify-center gap-4">

        {/* MODE 1: COUNTDOWN TIMER BAR */}
        {config.mode === 'countdown' && (
          <div className="flex-1 flex flex-wrap items-center justify-center gap-2 sm:gap-3 text-center">
            {badgeText && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold text-[10px] uppercase tracking-wider">
                <Flame className="h-3 w-3 text-amber-400" />
                <span>{badgeText}</span>
              </span>
            )}

            {boldText && (
              <span className="font-extrabold tracking-wide text-white text-xs sm:text-sm">
                {boldText}{subText ? ':' : ''}
              </span>
            )}

            {subText && (
              <span className="text-neutral-300 font-medium hidden md:inline">
                {subText}
              </span>
            )}

            {/* Live Countdown Clock Blocks */}
            <div className="inline-flex items-center gap-1 font-mono font-bold text-xs bg-neutral-900 border border-neutral-800 px-2 py-0.5 rounded-xs text-amber-300" dir="ltr">
              <Clock className="h-3 w-3 text-neutral-400" />
              <span dir={isAr ? 'rtl' : 'ltr'}>{isAr ? 'ينتهي خلال' : 'Ends in'}</span>
              <span className="bg-neutral-800 px-1 py-0.2 rounded text-white">{timeLeft.hours}</span>:
              <span className="bg-neutral-800 px-1 py-0.2 rounded text-white">{timeLeft.minutes}</span>:
              <span className="bg-neutral-800 px-1 py-0.2 rounded text-white">{timeLeft.seconds}</span>
            </div>

            {config.link && (
              <Link
                href={`/${locale}${config.link.startsWith('/') ? config.link : `/${config.link}`}`}
                className="inline-flex items-center gap-1 text-xs font-bold underline hover:text-amber-300 transition-colors ms-1"
              >
                <span>{isAr ? 'تسوق العرض' : 'Shop Now'}</span>
                <ArrowRight className="h-3 w-3 rtl:rotate-180" />
              </Link>
            )}
          </div>
        )}

        {/* MODE 2: FIXED PROMOTIONAL LINE */}
        {config.mode === 'fixed' && (
          <div className="flex-1 flex flex-wrap items-center justify-center gap-2 text-center">
            {badgeText && (
              <span className="px-2 py-0.5 rounded-full bg-white/10 text-white border border-white/20 font-bold text-[10px]">
                {badgeText}
              </span>
            )}
            {boldText && (
              <strong className="font-black tracking-wide text-white text-xs sm:text-sm">
                {boldText}
              </strong>
            )}
            {subText && (
              <span className="text-neutral-300 font-medium">
                {subText}
              </span>
            )}
            {config.link && (
              <Link
                href={`/${locale}${config.link.startsWith('/') ? config.link : `/${config.link}`}`}
                className="underline font-bold text-xs hover:text-white ms-1"
              >
                {isAr ? 'اكتشف الآن' : 'Explore'}
              </Link>
            )}
          </div>
        )}

        {/* MODE 3: AUTO ROTATING SLIDER */}
        {config.mode === 'slider' && (
          <div className="flex-1 flex items-center justify-center gap-2 text-center min-h-[22px]">
            <Tag className="h-3.5 w-3.5 text-amber-400 flex-shrink-0" />
            <p className="font-bold tracking-wide text-xs sm:text-sm text-neutral-100 transition-all duration-300">
              {activeSlideText}
            </p>
          </div>
        )}

        {/* MODE 4: TICKER / MARQUEE ANIMATION */}
        {config.mode === 'ticker' && (
          <div className="flex-1 overflow-hidden whitespace-nowrap relative">
            <div className="inline-block animate-[marquee_25s_linear_infinite] rtl:animate-[marquee-rtl_25s_linear_infinite]">
              {(tickerItems.length > 0 ? tickerItems : [primaryLine]).map((item, idx) => (
                <span
                  key={idx}
                  className={`font-bold text-xs sm:text-sm mx-6 ${idx % 2 === 0 ? 'text-white' : 'text-neutral-300'}`}
                >
                  {item}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
