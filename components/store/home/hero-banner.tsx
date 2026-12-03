'use client';
import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  ArrowRight,
  ArrowLeft,
  ChevronRight,
  ChevronLeft,
  Gift,
  Truck,
  Sparkles,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/types';

export interface HeroSlide {
  id: string;
  badge: { ar: string; en: string };
  title: { ar: string; en: string };
  subtitle: { ar: string; en: string };
  desktopImage?: string;
  mobileImage?: string;
  primaryCtaText: { ar: string; en: string };
  primaryCtaLink: string;
  secondaryCtaText?: { ar: string; en: string };
  secondaryCtaLink?: string;
  tagline?: { ar: string; en: string };
}

const DEFAULT_SLIDES: HeroSlide[] = [
  {
    id: 'slide-1',
    badge: {
      ar: 'تشكيلة 2026 التريندي',
      en: 'Trendy 2026 Collection',
    },
    title: {
      ar: 'كل اللي يعجبك ويكمّل ذوقك.. في مكان واحد',
      en: 'Trendy lifestyle finds & curated pieces — all in one place',
    },
    subtitle: {
      ar: 'تشكيلة واسعة ومتجددة من أجدد المنتجات التريندي اللي بتدور عليها، بالإضافة لقسم خاص ببوكسات الهدايا المتنسقة بأعلى ذوق.',
      en: 'A wide, curated selection of the latest trendy products, plus a dedicated gift boxes corner.',
    },
    desktopImage: 'https://images.unsplash.com/photo-1549465220-1a8b9238cd48?q=80&w=1200&auto=format&fit=crop',
    primaryCtaText: { ar: 'اتسوق دلوقتي', en: 'Shop Now' },
    primaryCtaLink: '/trending-gifts',
    secondaryCtaText: { ar: 'قسم بوكسات الهدايا', en: 'Gift Boxes' },
    secondaryCtaLink: '/gift-boxes',
    tagline: { ar: 'منتجات مختارة بعناية وجودة مضمونة', en: 'Curated quality pieces & fast delivery' },
  },
  {
    id: 'slide-2',
    badge: {
      ar: 'منتجات ليك وللي بتحبهم',
      en: 'For You & Your Loved Ones',
    },
    title: {
      ar: 'ستايل مختلف وجودة تشرفك كل يوم',
      en: 'Distinctive style & quality for everyday life',
    },
    subtitle: {
      ar: 'منتجات تريندي متنوعة بجودة عالية وتفاصيل شيك تناسب كل الأذواق، مع إمكانية التخصيص على منتجات مختارة.',
      en: 'Diverse, high-quality trendy products curated for every style, with optional customization on select items.',
    },
    desktopImage: 'https://images.unsplash.com/photo-1513519245088-0e12902e5a38?q=80&w=1200&auto=format&fit=crop',
    primaryCtaText: { ar: 'اكتشف الجديد', en: 'Discover New Arrivals' },
    primaryCtaLink: '/trending-gifts',
    secondaryCtaText: { ar: 'بوكسات الهدايا', en: 'Gift Boxes' },
    secondaryCtaLink: '/gift-boxes',
    tagline: { ar: 'تغليف شيك ومعاينة عند الاستلام', en: 'Elegant packaging & inspection on delivery' },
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
      ar: 'من القاهرة والجيزة وإسكندرية لكل المحافظات، طلبك بيوصلك في ميعاده بتغليف محمي وضمان استبدال فوري.',
      en: 'From Cairo & Alexandria to every governorate, delivered safely on time with our quality guarantee.',
    },
    desktopImage: 'https://images.unsplash.com/photo-1512909006721-3d6018887383?q=80&w=1200&auto=format&fit=crop',
    primaryCtaText: { ar: 'ابدأ التسوق', en: 'Start Shopping' },
    primaryCtaLink: '/trending-gifts',
    secondaryCtaText: { ar: 'ابحث عن منتج', en: 'Search Store' },
    secondaryCtaLink: '/search',
    tagline: { ar: 'دفع عند الاستلام أو إنستاباي ومحافظ إلكترونية', en: 'Cash on Delivery, InstaPay & Wallets' },
  },
];

interface HeroBannerProps {
  locale: Locale;
}

export function HeroBanner({ locale }: HeroBannerProps) {
  const isAr = locale === 'ar';
  const [slides, setSlides] = useState<HeroSlide[]>(DEFAULT_SLIDES);
  const [currentSlideIndex, setCurrentSlideIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // Sync slides in real-time from Firestore website_settings/hero_carousel
  useEffect(() => {
    const unsubscribe = onSnapshot(
      doc(db, 'website_settings', 'hero_carousel'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          if (Array.isArray(data.slides) && data.slides.length > 0) {
            setSlides(data.slides);
          }
        }
      },
      (err) => {
        console.warn('Hero carousel listener error:', err);
      }
    );

    return () => unsubscribe();
  }, []);

  // Auto-play slideshow every 5 seconds (paused when hovered)
  useEffect(() => {
    if (isHovered || slides.length <= 1) return;

    timerRef.current = setInterval(() => {
      setCurrentSlideIndex((prev) => (prev + 1) % slides.length);
    }, 5000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isHovered, slides.length]);

  const goToNextSlide = () => {
    setCurrentSlideIndex((prev) => (prev + 1) % slides.length);
  };

  const goToPrevSlide = () => {
    setCurrentSlideIndex((prev) => (prev - 1 + slides.length) % slides.length);
  };

  const currentSlide = slides[currentSlideIndex] || slides[0];

  return (
    <section
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className="relative overflow-hidden bg-white dark:bg-[#111111] border-b border-neutral-200 dark:border-neutral-800 transition-colors"
      aria-label="Hero Carousel"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 md:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          {/* Main Slide Copy Column */}
          <div className="lg:col-span-7 space-y-6 animate-in fade-in duration-300">
            {/* Slide Badge */}
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-neutral-100 dark:bg-neutral-800 rounded-xs border border-neutral-200 dark:border-neutral-700">
              <Sparkles className="h-3.5 w-3.5 text-neutral-900 dark:text-neutral-100" />
              <span className="text-[11px] font-bold text-neutral-800 dark:text-neutral-200 tracking-widest uppercase">
                {currentSlide.badge[locale] || currentSlide.badge.ar}
              </span>
            </div>

            {/* Slide Headline */}
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-neutral-950 dark:text-white leading-[1.18] tracking-tight min-h-[75px] sm:min-h-[90px]">
              {currentSlide.title[locale] || currentSlide.title.ar}
            </h1>

            {/* Slide Subtitle */}
            <p className="text-sm sm:text-base lg:text-lg text-neutral-600 dark:text-neutral-400 leading-relaxed max-w-xl min-h-[50px]">
              {currentSlide.subtitle[locale] || currentSlide.subtitle.ar}
            </p>

            {/* CTAs */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link href={`/${locale}${currentSlide.primaryCtaLink.startsWith('/') ? currentSlide.primaryCtaLink : `/${currentSlide.primaryCtaLink}`}`}>
                <Button size="lg" variant="primary" className="font-bold tracking-wider px-7">
                  {currentSlide.primaryCtaText[locale] || currentSlide.primaryCtaText.ar}
                </Button>
              </Link>

              {currentSlide.secondaryCtaText && currentSlide.secondaryCtaLink && (
                <Link href={`/${locale}${currentSlide.secondaryCtaLink.startsWith('/') ? currentSlide.secondaryCtaLink : `/${currentSlide.secondaryCtaLink}`}`}>
                  <Button size="lg" variant="outline" rightIcon={<ArrowRight className="h-4 w-4 rtl:rotate-180" />}>
                    {currentSlide.secondaryCtaText[locale] || currentSlide.secondaryCtaText.ar}
                  </Button>
                </Link>
              )}
            </div>

            {/* Brand Value Propositions */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 border-t border-neutral-200 dark:border-neutral-800">
              <div className="flex items-center gap-2.5">
                <Gift className="h-4 w-4 text-neutral-900 dark:text-white flex-shrink-0" />
                <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  {isAr ? 'تغليف ملكي مجاني' : 'Complimentary Luxury Packaging'}
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <Truck className="h-4 w-4 text-neutral-900 dark:text-white flex-shrink-0" />
                <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  {isAr ? 'شحن لكافة محافظات ومراكز مصر' : 'All 27 Governorates Delivered'}
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <SlidersHorizontal className="h-4 w-4 text-neutral-900 dark:text-white flex-shrink-0" />
                <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  {isAr ? 'تخصيص بالاسم وحفر ليزر' : 'Laser Customization'}
                </span>
              </div>
            </div>
          </div>

          {/* Slide Visual Column with High-Resolution Image Card */}
          <div className="lg:col-span-5 relative">
            <div className="relative rounded-sm overflow-hidden bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 aspect-[4/5] shadow-lg group">
              {currentSlide.desktopImage ? (
                <Image
                  src={currentSlide.desktopImage}
                  alt={currentSlide.title[locale] || currentSlide.title.ar}
                  fill
                  priority
                  className="object-cover transition-transform duration-700 group-hover:scale-105"
                  sizes="(max-width: 1024px) 100vw, 40vw"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-neutral-400">
                  <Gift className="h-16 w-16 stroke-1" />
                </div>
              )}

              {/* Gradient Scrim */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />

              {/* Floating Tagline at bottom of image */}
              <div className="absolute bottom-5 inset-x-5 p-4 rounded-sm bg-black/60 backdrop-blur-md border border-white/10 text-white">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold truncate">
                    {currentSlide.tagline?.[locale] || currentSlide.tagline?.ar || (isAr ? 'هدايا استثنائية من جيفورا' : 'Exceptional Gifts by Givora')}
                  </span>
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-white/20 text-white flex-shrink-0">
                    {currentSlideIndex + 1} / {slides.length}
                  </span>
                </div>
              </div>
            </div>

            {/* Slider Arrow Controls */}
            {slides.length > 1 && (
              <div className="absolute top-1/2 -translate-y-1/2 inset-x-2 flex items-center justify-between pointer-events-none z-10">
                <button
                  type="button"
                  onClick={goToPrevSlide}
                  className="w-10 h-10 rounded-full bg-white/80 dark:bg-neutral-900/80 backdrop-blur-md border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white flex items-center justify-center hover:scale-110 shadow-md transition-all cursor-pointer pointer-events-auto"
                  aria-label={isAr ? 'الشريحة السابقة' : 'Previous slide'}
                >
                  <ChevronLeft className="h-5 w-5 rtl:rotate-180" />
                </button>

                <button
                  type="button"
                  onClick={goToNextSlide}
                  className="w-10 h-10 rounded-full bg-white/80 dark:bg-neutral-900/80 backdrop-blur-md border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white flex items-center justify-center hover:scale-110 shadow-md transition-all cursor-pointer pointer-events-auto"
                  aria-label={isAr ? 'الشريحة التالية' : 'Next slide'}
                >
                  <ChevronRight className="h-5 w-5 rtl:rotate-180" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Carousel Indicators / Dots at bottom */}
        {slides.length > 1 && (
          <div className="flex items-center justify-center gap-2 pt-8">
            {slides.map((slide, idx) => (
              <button
                key={slide.id || idx}
                type="button"
                onClick={() => setCurrentSlideIndex(idx)}
                className={`h-2 transition-all rounded-full cursor-pointer ${
                  currentSlideIndex === idx
                    ? 'w-8 bg-black dark:bg-white'
                    : 'w-2 bg-neutral-300 dark:bg-neutral-700 hover:bg-neutral-400'
                }`}
                aria-label={`Go to slide ${idx + 1}`}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
