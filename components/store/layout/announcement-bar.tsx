'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { X, Truck, Gift, ShieldCheck, Flame, Clock, Sparkles, ArrowRight } from 'lucide-react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Locale } from '@/types';

export interface AnnouncementBarConfig {
  isVisible: boolean;
  allowDismiss?: boolean;
  mode: 'fixed' | 'ticker' | 'slider' | 'countdown';
  boldText: { ar: string; en: string };
  subText: { ar: string; en: string };
  badge?: { ar: string; en: string };
  link?: string;
  countdownEndDate?: string;
  messages?: { ar: string; en: string }[];
}

const DEFAULT_CONFIG: AnnouncementBarConfig = {
  isVisible: true,
  allowDismiss: true,
  mode: 'countdown',
  boldText: {
    ar: 'عروض الموسم الحصرية',
    en: 'Season Special Offer',
  },
  subText: {
    ar: 'شحن مجاني لكافة محافظات مصر للطلبات فوق 1000 ج.م مع كارت إهداء مجاني',
    en: 'Free shipping across Egypt on orders over 1000 EGP + complimentary gift card',
  },
  badge: {
    ar: 'لفترة محدودة',
    en: 'Limited Time',
  },
  link: '/gift-boxes',
  countdownEndDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
  messages: [
    {
      ar: 'شحن مجاني وتوصيل سريع لكافة محافظات ومراكز مصر',
      en: 'Free shipping & fast delivery across all Egypt governorates',
    },
    {
      ar: 'مش مجرد هدية.. لحظة تذكارية تدوم بتغليف أنيق',
      en: 'More than a gift — an unforgettable memorable moment',
    },
    {
      ar: 'تخصيص فوري بالاسم وحفر ليزر عالي الدقة على هداياك',
      en: 'Instant personalization with precision laser engraving',
    },
  ],
};

export function AnnouncementBar() {
  const pathname = usePathname();
  const locale: Locale = pathname.startsWith('/en') ? 'en' : 'ar';
  const isAr = locale === 'ar';

  const [config, setConfig] = useState<AnnouncementBarConfig>(DEFAULT_CONFIG);
  const [isDismissed, setIsDismissed] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      return sessionStorage.getItem('givora_announcement_bar_closed') === 'true';
    } catch {
      return false;
    }
  });
  const [currentSlideIndex, setCurrentSlideIndex] = useState(0);
  const [timeLeft, setTimeLeft] = useState<{ hours: string; minutes: string; seconds: string }>({
    hours: '24',
    minutes: '00',
    seconds: '00',
  });

  // Listen to Firestore settings in real time
  useEffect(() => {
    const unsubscribe = onSnapshot(
      doc(db, 'website_settings', 'announcement_bar'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<AnnouncementBarConfig>;
          setConfig((prev) => ({
            ...prev,
            ...data,
          }));
        }
      },
      (err) => {
        console.warn('Failed to listen to announcement bar config:', err);
      }
    );

    return () => unsubscribe();
  }, []);

  // Slider mode rotation
  useEffect(() => {
    if (config.mode !== 'slider') return;
    const messages = config.messages || DEFAULT_CONFIG.messages || [];
    if (messages.length <= 1) return;

    const interval = setInterval(() => {
      setCurrentSlideIndex((prev) => (prev + 1) % messages.length);
    }, 4500);

    return () => clearInterval(interval);
  }, [config.mode, config.messages]);

  // Countdown timer clock
  useEffect(() => {
    if (config.mode !== 'countdown') return;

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
  }, [config.mode, config.countdownEndDate]);

  // Don't render if dismissed or explicitly hidden from admin
  if (isDismissed || !config.isVisible) return null;

  const messages = config.messages && config.messages.length > 0 ? config.messages : DEFAULT_CONFIG.messages!;

  return (
    <aside
      aria-label="Announcement"
      className="bg-neutral-950 text-white dark:bg-black dark:text-neutral-100 py-2 sm:py-2.5 px-4 relative border-b border-neutral-800 z-50 text-xs select-none shadow-xs"
    >
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
        {/* Spacer for centering */}
        <div className="w-6 hidden sm:block" />

        {/* MODE 1: COUNTDOWN TIMER BAR */}
        {config.mode === 'countdown' && (
          <div className="flex-1 flex flex-wrap items-center justify-center gap-2 sm:gap-3 text-center">
            {config.badge && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold text-[10px] uppercase tracking-wider">
                <Flame className="h-3 w-3 text-amber-400" />
                <span>{config.badge[locale] || config.badge.ar}</span>
              </span>
            )}

            <span className="font-extrabold tracking-wide text-white text-xs sm:text-sm">
              {config.boldText[locale] || config.boldText.ar}:
            </span>

            <span className="text-neutral-300 font-medium hidden md:inline">
              {config.subText[locale] || config.subText.ar}
            </span>

            {/* Live Countdown Clock Blocks */}
            <div className="inline-flex items-center gap-1 font-mono font-bold text-xs bg-neutral-900 border border-neutral-800 px-2 py-0.5 rounded-xs text-amber-300">
              <Clock className="h-3 w-3 text-neutral-400" />
              <span>{isAr ? 'ينتهي خلال' : 'Ends in'}</span>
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
            {config.badge && (
              <span className="px-2 py-0.5 rounded-full bg-white/10 text-white border border-white/20 font-bold text-[10px]">
                {config.badge[locale] || config.badge.ar}
              </span>
            )}
            <strong className="font-black tracking-wide text-white text-xs sm:text-sm">
              {config.boldText[locale] || config.boldText.ar}
            </strong>
            <span className="text-neutral-300 font-medium">
              {config.subText[locale] || config.subText.ar}
            </span>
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
            <Sparkles className="h-3.5 w-3.5 text-amber-400 flex-shrink-0 animate-pulse" />
            <p className="font-bold tracking-wide text-xs sm:text-sm text-neutral-100 transition-all duration-300">
              {messages[currentSlideIndex]?.[locale] || messages[currentSlideIndex]?.ar}
            </p>
          </div>
        )}

        {/* MODE 4: TICKER / MARQUEE ANIMATION */}
        {config.mode === 'ticker' && (
          <div className="flex-1 overflow-hidden whitespace-nowrap relative">
            <div className="inline-block animate-[marquee_25s_linear_infinite] rtl:animate-[marquee-rtl_25s_linear_infinite]">
              <span className="font-bold text-xs sm:text-sm mx-6 text-white">
                {config.boldText[locale] || config.boldText.ar} — {config.subText[locale] || config.subText.ar}
              </span>
              <span className="font-bold text-xs sm:text-sm mx-6 text-neutral-300">
                {messages[0]?.[locale] || messages[0]?.ar}
              </span>
              <span className="font-bold text-xs sm:text-sm mx-6 text-white">
                {messages[1]?.[locale] || messages[1]?.ar}
              </span>
            </div>
          </div>
        )}

        {/* Dismiss Button */}
        {config.allowDismiss !== false && (
          <button
            onClick={() => {
              setIsDismissed(true);
              try {
                sessionStorage.setItem('givora_announcement_bar_closed', 'true');
              } catch (_) {}
            }}
            className="w-7 h-7 rounded-full flex items-center justify-center text-neutral-400 hover:text-white hover:bg-neutral-800 active:scale-95 transition-all flex-shrink-0 cursor-pointer"
            aria-label={isAr ? 'إغلاق الشريط الإعلاني' : 'Close announcement bar'}
            title={isAr ? 'إغلاق الشريط الإعلاني' : 'Close announcement bar'}
          >
            <X className="h-4 w-4 stroke-[2.5]" />
          </button>
        )}
      </div>
    </aside>
  );
}
