'use client';
import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  ChevronRight,
  ChevronLeft,
  Search,
  ShoppingBag,
  ArrowDown,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Locale } from '@/types';

export interface HeroSlide {
  id: string;
  badge?: { ar: string; en: string };
  title: { ar: string; en: string };
  subtitle?: { ar: string; en: string };
  desktopImage?: string;
  mobileImage?: string;
  primaryCtaText?: { ar: string; en: string };
  primaryCtaLink?: string;
  secondaryCtaText?: { ar: string; en: string };
  secondaryCtaLink?: string;
  tagline?: { ar: string; en: string };
}

export const DEFAULT_HERO_SLIDES: HeroSlide[] = [
  {
    id: 'slide-1',
    badge: {
      ar: 'تشكيلة 2026 التريندي',
      en: 'Trendy 2026 Collection',
    },
    title: {
      ar: 'كل اللي يعجبك ويكمّل ذوقك.. في مكان واحد',
      en: 'Trendy lifestyle finds & curated pieces in one place',
    },
    subtitle: {
      ar: 'تشكيلة واسعة ومتجددة من أجدد المنتجات التريندي وبوكسات الهدايا المختارة بأعلى ذوق وجودة.',
      en: 'A wide, ever-evolving selection of trendy products and curated gift boxes.',
    },
    desktopImage: 'https://images.unsplash.com/photo-1549465220-1a8b9238cd48?q=80&w=1600&auto=format&fit=crop',
    primaryCtaText: { ar: 'اطلب دلوقتي', en: 'Order Now' },
    primaryCtaLink: '#main-categories',
    secondaryCtaText: { ar: 'ابحث عن منتج', en: 'Search Product' },
    secondaryCtaLink: '/search',
  },
  {
    id: 'slide-2',
    badge: {
      ar: 'اختيارات يومية بذوق مختلف',
      en: 'Everyday Luxury & Style',
    },
    title: {
      ar: 'ستايل مختلف وجودة تشرفك كل يوم',
      en: 'Distinctive style & quality for everyday life',
    },
    subtitle: {
      ar: 'منتجات تريندي متنوعة بتفاصيل شيك تناسب كل الأذواق، بتغليف فاخر وتوصيل سريع.',
      en: 'Diverse, high-quality trendy products crafted for every taste with fast delivery.',
    },
    desktopImage: 'https://images.unsplash.com/photo-1513519245088-0e12902e5a38?q=80&w=1600&auto=format&fit=crop',
    primaryCtaText: { ar: 'اطلب دلوقتي', en: 'Order Now' },
    primaryCtaLink: '#main-categories',
    secondaryCtaText: { ar: 'ابحث عن منتج', en: 'Search Product' },
    secondaryCtaLink: '/search',
  },
  {
    id: 'slide-3',
    badge: {
      ar: 'شحن سريع لكل محافظات مصر',
      en: 'Fast Nationwide Delivery',
    },
    title: {
      ar: 'توصيل سريع وآمن لحد باب البيت في كل مصر',
      en: 'Fast doorstep delivery across all Egyptian governorates',
    },
    subtitle: {
      ar: 'من القاهرة والجيزة وإسكندرية لكل المحافظات، طلبك بيوصلك في ميعاده بتغليف محمي وضمان استبدال.',
      en: 'Delivered safely on time across Egypt with protective packaging and quality guarantee.',
    },
    desktopImage: 'https://images.unsplash.com/photo-1512909006721-3d6018887383?q=80&w=1600&auto=format&fit=crop',
    primaryCtaText: { ar: 'اطلب دلوقتي', en: 'Order Now' },
    primaryCtaLink: '#main-categories',
    secondaryCtaText: { ar: 'ابحث عن منتج', en: 'Search Product' },
    secondaryCtaLink: '/search',
  },
];

interface HeroBannerProps {
  locale: Locale;
  initialSlides?: HeroSlide[];
}

export function HeroBanner({ locale, initialSlides }: HeroBannerProps) {
  const isAr = locale === 'ar';
  const [slides, setSlides] = useState<HeroSlide[]>(
    initialSlides && initialSlides.length > 0 ? initialSlides : DEFAULT_HERO_SLIDES
  );
  const [currentSlideIndex, setCurrentSlideIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const touchStartX = useRef<number | null>(null);

  // One-time fetch ONLY if SSR didn't already provide initialSlides (zero persistent WebChannels!)
  useEffect(() => {
    if (initialSlides && initialSlides.length > 0) return;
    let cancelled = false;
    getDoc(doc(db, 'website_settings', 'hero_carousel'))
      .then((snap) => {
        if (cancelled || !snap.exists()) return;
        const data = snap.data();
        if (Array.isArray(data.slides) && data.slides.length > 0) {
          setSlides(data.slides);
          setCurrentSlideIndex((prev) => (prev >= data.slides.length ? 0 : prev));
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [initialSlides]);

  // Auto-advance every 5 seconds
  useEffect(() => {
    if (isPaused || slides.length <= 1) return;

    timerRef.current = setInterval(() => {
      setCurrentSlideIndex((prev) => (prev + 1) % slides.length);
    }, 5000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isPaused, slides.length]);

  const goToNextSlide = () => {
    setCurrentSlideIndex((prev) => (prev + 1) % slides.length);
  };

  const goToPrevSlide = () => {
    setCurrentSlideIndex((prev) => (prev - 1 + slides.length) % slides.length);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    setIsPaused(true);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current !== null && slides.length > 1) {
      const diff = e.changedTouches[0].clientX - touchStartX.current;
      if (Math.abs(diff) > 45) {
        if (isAr) {
          if (diff > 0) goToNextSlide();
          else goToPrevSlide();
        } else {
          if (diff < 0) goToNextSlide();
          else goToPrevSlide();
        }
      }
    }
    touchStartX.current = null;
    setIsPaused(false);
  };

  const scrollToCategories = () => {
    const target = document.getElementById('main-categories');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const currentSlide = slides[currentSlideIndex] || slides[0];
  const badgeText = currentSlide.badge?.[locale] || currentSlide.badge?.ar || '';
  const titleText = currentSlide.title?.[locale] || currentSlide.title?.ar || '';
  const subtitleText = currentSlide.subtitle?.[locale] || currentSlide.subtitle?.ar || '';
  const primaryText =
    currentSlide.primaryCtaText?.[locale] ||
    currentSlide.primaryCtaText?.ar ||
    (isAr ? 'اطلب دلوقتي' : 'Order Now');
  const primaryLink = currentSlide.primaryCtaLink || '#main-categories';
  const secondaryText =
    currentSlide.secondaryCtaText?.[locale] ||
    currentSlide.secondaryCtaText?.ar ||
    (isAr ? 'ابحث عن منتج' : 'Search Product');
  const secondaryLink = currentSlide.secondaryCtaLink || '/search';

  const isScrollPrimary = !primaryLink || primaryLink === '#main-categories' || primaryLink.startsWith('#');

  return (
    <section
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="relative w-full h-[460px] sm:h-[540px] lg:h-[620px] overflow-hidden bg-neutral-950 select-none"
      aria-label="Hero Banner Carousel"
    >
      {/* Full-Width Stacked Banner Backgrounds with Smooth Crossfade */}
      {slides.map((slide, idx) => {
        const isActive = idx === currentSlideIndex;
        const desktopImg = slide.desktopImage || '';
        const mobileImg = slide.mobileImage || desktopImg;

        const isLcp = idx === 0;
        const hasDistinctMobileImg = Boolean(slide.mobileImage && slide.mobileImage !== slide.desktopImage);

        return (
          <div
            key={slide.id || idx}
            className={`absolute inset-0 transition-opacity duration-700 ease-out ${
              isActive ? 'opacity-100 z-[1]' : 'opacity-0 z-0 pointer-events-none'
            }`}
            aria-hidden={!isActive}
          >
            {hasDistinctMobileImg ? (
              <>
                {/* Desktop Image */}
                {desktopImg && (
                  <Image
                    src={desktopImg}
                    alt={slide.title?.[locale] || slide.title?.ar || 'Givora Banner'}
                    fill
                    priority={isLcp}
                    fetchPriority={isLcp ? 'high' : 'low'}
                    loading={isLcp ? 'eager' : 'lazy'}
                    quality={75}
                    sizes="100vw"
                    className={`hidden sm:block object-cover transition-transform duration-[6000ms] ease-out ${
                      isActive ? 'scale-105' : 'scale-100'
                    }`}
                  />
                )}
                {/* Mobile Image */}
                {mobileImg && (
                  <Image
                    src={mobileImg}
                    alt={slide.title?.[locale] || slide.title?.ar || 'Givora Banner'}
                    fill
                    priority={isLcp}
                    fetchPriority={isLcp ? 'high' : 'low'}
                    loading={isLcp ? 'eager' : 'lazy'}
                    quality={75}
                    sizes="100vw"
                    className={`sm:hidden object-cover transition-transform duration-[6000ms] ease-out ${
                      isActive ? 'scale-105' : 'scale-100'
                    }`}
                  />
                )}
              </>
            ) : (
              desktopImg && (
                <Image
                  src={desktopImg}
                  alt={slide.title?.[locale] || slide.title?.ar || 'Givora Banner'}
                  fill
                  priority={isLcp}
                  fetchPriority={isLcp ? 'high' : 'low'}
                  loading={isLcp ? 'eager' : 'lazy'}
                  quality={75}
                  sizes="100vw"
                  className={`object-cover transition-transform duration-[6000ms] ease-out ${
                    isActive ? 'scale-105' : 'scale-100'
                  }`}
                />
              )
            )}
          </div>
        );
      })}

      {/* Luxury Multi-Layer Dark Overlay for Crisp Typography Contrast */}
      <div className="absolute inset-0 z-[2] bg-gradient-to-b from-black/55 via-black/45 to-black/75" />
      <div className="absolute inset-0 z-[2] bg-[radial-gradient(circle_at_center,rgba(0,0,0,0.22)_0%,rgba(0,0,0,0.62)_100%)]" />

      {/* Centered Premium Text & CTAs */}
      <div className="relative z-[5] h-full max-w-5xl mx-auto px-5 sm:px-10 flex flex-col items-center justify-center text-center">
        <div
          key={currentSlide.id || currentSlideIndex}
          className="space-y-4 sm:space-y-5 max-w-3xl animate-in fade-in slide-in-from-bottom-2 duration-500"
        >
          {badgeText && (
            <div className="inline-flex items-center px-3.5 py-1 rounded-full bg-white/15 backdrop-blur-md border border-white/25">
              <span className="text-[11px] sm:text-xs font-bold tracking-wider uppercase text-white">
                {badgeText}
              </span>
            </div>
          )}

          {titleText && (
            <h1 className="text-2xl sm:text-4xl md:text-5xl lg:text-[54px] font-extrabold text-white leading-[1.2] tracking-tight drop-shadow-[0_2px_16px_rgba(0,0,0,0.45)]">
              {titleText}
            </h1>
          )}

          {subtitleText && (
            <p className="text-xs sm:text-base lg:text-lg text-white/85 max-w-2xl mx-auto leading-relaxed font-normal drop-shadow-[0_1px_8px_rgba(0,0,0,0.4)]">
              {subtitleText}
            </p>
          )}

          {/* Centered CTA Buttons */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-3 sm:pt-4">
            {isScrollPrimary ? (
              <button
                type="button"
                onClick={scrollToCategories}
                className="inline-flex items-center justify-center gap-2 h-11 sm:h-12 px-6 sm:px-8 rounded-sm bg-white text-neutral-950 hover:bg-neutral-100 active:scale-[0.98] font-extrabold text-sm sm:text-base shadow-xl transition-all cursor-pointer"
              >
                <ShoppingBag className="h-4 w-4" />
                <span>{primaryText}</span>
                <ArrowDown className="h-4 w-4 opacity-70" />
              </button>
            ) : (
              <Link
                href={`/${locale}${primaryLink.startsWith('/') ? primaryLink : `/${primaryLink}`}`}
                className="inline-flex items-center justify-center gap-2 h-11 sm:h-12 px-6 sm:px-8 rounded-sm bg-white text-neutral-950 hover:bg-neutral-100 active:scale-[0.98] font-extrabold text-sm sm:text-base shadow-xl transition-all"
              >
                <ShoppingBag className="h-4 w-4" />
                <span>{primaryText}</span>
              </Link>
            )}

            <Link
              href={`/${locale}${secondaryLink.startsWith('/') ? secondaryLink : `/${secondaryLink}`}`}
              className="inline-flex items-center justify-center gap-2 h-11 sm:h-12 px-5 sm:px-7 rounded-sm bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/40 text-white active:scale-[0.98] font-bold text-sm sm:text-base transition-all"
            >
              <Search className="h-4 w-4" />
              <span>{secondaryText}</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Desktop Left / Right Navigation Arrows */}
      {slides.length > 1 && (
        <div className="hidden sm:flex absolute inset-x-4 lg:inset-x-8 top-1/2 -translate-y-1/2 items-center justify-between z-[6] pointer-events-none">
          <button
            type="button"
            onClick={goToPrevSlide}
            className="w-11 h-11 rounded-full bg-black/35 hover:bg-black/60 backdrop-blur-md border border-white/20 text-white flex items-center justify-center transition-all cursor-pointer pointer-events-auto"
            aria-label={isAr ? 'البانر السابق' : 'Previous banner'}
          >
            <ChevronLeft className="h-5 w-5 rtl:rotate-180" />
          </button>

          <button
            type="button"
            onClick={goToNextSlide}
            className="w-11 h-11 rounded-full bg-black/35 hover:bg-black/60 backdrop-blur-md border border-white/20 text-white flex items-center justify-center transition-all cursor-pointer pointer-events-auto"
            aria-label={isAr ? 'البانر التالي' : 'Next banner'}
          >
            <ChevronRight className="h-5 w-5 rtl:rotate-180" />
          </button>
        </div>
      )}

      {/* Bottom Slide Indicators */}
      {slides.length > 1 && (
        <div className="absolute bottom-5 inset-x-0 z-[6] flex items-center justify-center gap-2">
          {slides.map((slide, idx) => (
            <button
              key={slide.id || idx}
              type="button"
              onClick={() => setCurrentSlideIndex(idx)}
              className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                currentSlideIndex === idx
                  ? 'w-9 bg-white'
                  : 'w-2.5 bg-white/45 hover:bg-white/75'
              }`}
              aria-label={`Slide ${idx + 1}`}
            />
          ))}
        </div>
      )}
    </section>
  );
}
