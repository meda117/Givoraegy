'use client';
import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Gift,
  Sparkles,
  SlidersHorizontal,
  Flame,
  Star,
  CheckCircle,
  Package,
} from 'lucide-react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { ProductCard } from '@/components/store/product/product-card';
import { Button } from '@/components/ui/button';
import { formatPrice, t } from '@/lib/utils';
import type { Locale, Product } from '@/types';

interface CategoryShowcasesProps {
  locale: Locale;
}

export function CategoryShowcases({ locale }: CategoryShowcasesProps) {
  const isAr = locale === 'ar';
  const [giftBoxProducts, setGiftBoxProducts] = useState<Product[]>([]);
  const [personalizedProducts, setPersonalizedProducts] = useState<Product[]>([]);
  const [trendingProducts, setTrendingProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Horizontal scroll ref for trending rail
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, 'products'),
      (snap) => {
        const all: Product[] = [];
        snap.forEach((d) => {
          const data = d.data() as Product;
          if (!data.status || data.status === 'published') {
            all.push({ ...(data as object), id: d.id } as Product);
          }
        });

        // 1. Gift boxes
        const boxes = all.filter(
          (p) =>
            p.type === 'gift_box' ||
            p.type === 'gift-box' ||
            p.mainCategory === 'gift-boxes' ||
            (p.categoryIds && p.categoryIds.includes('gift-boxes'))
        );
        setGiftBoxProducts(boxes.slice(0, 3));

        // 2. Personalized / Engraved / Printed
        const personalized = all.filter(
          (p) =>
            p.isPrintable ||
            p.isEngravable ||
            p.type === 'engraved' ||
            p.type === 'printed' ||
            p.mainCategory === 'trending-gifts' ||
            (p.categoryIds && p.categoryIds.includes('personalized')) ||
            Boolean((p as any).customizationType)
        );
        setPersonalizedProducts(personalized.slice(0, 4));

        // 3. Trending / Best Sellers
        const trending = all.filter((p) => p.isBestSeller || p.isNewArrival || p.isFeatured);
        setTrendingProducts(trending.length > 0 ? trending.slice(0, 8) : all.slice(0, 8));
        setIsLoading(false);
      },
      (err) => {
        console.warn('Failed to listen showcase products from Firestore:', err);
        setIsLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  const handleScroll = (direction: 'left' | 'right') => {
    if (!scrollRef.current) return;
    const distance = 320;
    const sign = direction === 'left' ? -1 : 1;
    scrollRef.current.scrollBy({ left: distance * sign, behavior: 'smooth' });
  };

  return (
    <div className="space-y-20 py-8">
      {/* ============================================================ */}
      {/* SHOWCASE SECTION 1: SIGNATURE GIFT BOXES (Split Banner + Grid) */}
      {/* ============================================================ */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        {/* Section Header with Premium Summary Badge */}
        <div className="flex flex-col sm:flex-row items-start sm:items-end justify-between gap-4 mb-8 pb-4 border-b border-[var(--border-color)]">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20 text-[11px] font-bold uppercase tracking-wider mb-2">
              <Gift className="h-3.5 w-3.5" />
              <span>{isAr ? 'بوكس الهدايا المتكامل • تصميم متكامل' : 'Signature Gift Boxes • Complete Experience'}</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-main)] tracking-tight">
              {isAr ? 'بوكسات الهدايا' : 'Signature Gift Boxes'}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
              {isAr
                ? 'تشكيلة متكاملة مع تغليف أنيق، شريط ستان، وكارت إهداء بكلماتك الخاصة'
                : 'Curated gift boxes with signature ribbons, elegant packaging, and custom message cards'}
            </p>
          </div>

          <Link
            href={`/${locale}/gift-boxes`}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[var(--text-main)] hover:text-amber-600 transition-colors"
          >
            <span>{isAr ? 'استكشف كافة البوكسات' : 'View All Boxes'}</span>
            <ArrowRight className="h-4 w-4 rtl:rotate-180" />
          </Link>
        </div>

        {/* Layout 1: Split Luxury Banner Card on Left + 3 Products Grid on Right */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left Column: Big Visual Anchor Banner */}
          <div className="lg:col-span-5 bg-neutral-900 text-white dark:bg-black rounded-sm p-8 sm:p-10 flex flex-col justify-between relative overflow-hidden shadow-lg border border-neutral-800">
            {/* Background Texture & Glow */}
            <div className="absolute top-0 end-0 w-64 h-64 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute bottom-0 start-0 w-64 h-64 bg-white/5 rounded-full blur-3xl pointer-events-none" />

            <div className="relative z-10 space-y-4">
              <span className="text-[10px] font-bold tracking-widest uppercase px-2.5 py-1 rounded-xs bg-white/10 text-white border border-white/20 inline-block">
                {isAr ? 'تشكيلة حصرية من جيفورا' : 'Givora Signature Collection'}
              </span>
              <h3 className="text-2xl sm:text-3xl font-extrabold text-white leading-tight">
                {isAr ? 'بوكسات هدايا متكاملة لكل مناسبة خاصة' : 'Curated Luxury Gift Boxes for Every Occasion'}
              </h3>
              <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed">
                {isAr
                  ? 'مجموعات هدايا منسقة بعناية فائقة، بتغليف ملكي وكارت إهداء بكلماتك يوصل لباب البيت بأعلى معايير الأناقة.'
                  : 'Curated gift sets packaged with elegance and a custom gift card delivered to their doorstep.'}
              </p>
            </div>

            <div className="relative z-10 pt-8 space-y-4">
              <div className="flex items-center gap-2 text-xs text-amber-300">
                <CheckCircle className="h-4 w-4" />
                <span>{isAr ? 'جاهز للشحن الفوري لجميع محافظات مصر' : 'Ready for fast nationwide shipping'}</span>
              </div>

              <Link href={`/${locale}/gift-boxes`} className="block">
                <Button fullWidth size="lg" className="bg-white text-black hover:bg-neutral-200 font-bold text-xs uppercase tracking-wider">
                  {isAr ? 'استكشف بوكسات الهدايا' : 'Explore Gift Boxes'}
                </Button>
              </Link>
            </div>
          </div>

          {/* Right Column: 3 Curated Products */}
          <div className="lg:col-span-7">
            {giftBoxProducts.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 h-full">
                {giftBoxProducts.map((prod) => (
                  <ProductCard key={prod.id} product={prod} locale={locale} />
                ))}
              </div>
            ) : (
              <div className="h-full min-h-[300px] rounded-sm border border-dashed border-[var(--border-color)] bg-[var(--card-bg)] flex flex-col items-center justify-center p-6 text-center">
                <Package className="h-10 w-10 text-[var(--text-secondary)] mb-2 stroke-1" />
                <p className="text-xs text-[var(--text-secondary)] font-medium">
                  {isAr ? 'جاري تحديث تشكيلة البوكسات...' : 'Loading signature gift boxes...'}
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ============================================================ */}
      {/* SHOWCASE SECTION 2: PERSONALIZED GIFTS (Aesthetic Ribbon Banner + 4-Col Grid) */}
      {/* ============================================================ */}
      <section className="bg-neutral-50 dark:bg-[#151515] py-16 border-y border-[var(--border-color)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          {/* Header with Premium Summary Badge */}
          <div className="text-center max-w-2xl mx-auto mb-10 space-y-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-[11px] font-bold uppercase tracking-wider">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>{isAr ? 'تخصيص فوري بالاسم والصور • حفر ليزر مجاني' : 'Instant Laser Personalization'}</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-main)] tracking-tight">
              {isAr ? 'هدايا مخصصة بالاسم وتفاصيلك المميزة' : 'Personalized & Laser-Engraved Gifts'}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
              {isAr
                ? 'سلاسل، ميداليات، أباجورات مضيئة، وبرواز صور مصمم خصيصاً ليخلد أروع اللحظات'
                : 'Custom necklaces, keychains, illuminated frames, and keepsake gifts created uniquely for you'}
            </p>
          </div>

          {/* Layout 2: 4-Column Card Grid */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6">
            {personalizedProducts.length > 0 ? (
              personalizedProducts.map((prod) => (
                <div key={prod.id} className="relative group">
                  <ProductCard product={prod} locale={locale} />
                  <div className="mt-2 text-center">
                    <span className="inline-block text-[10px] font-bold text-neutral-600 dark:text-neutral-400 bg-white dark:bg-neutral-900 border border-[var(--border-color)] px-2 py-0.5 rounded-full">
                      {isAr ? 'حفر ليزر مجاني بالاسم' : 'Free Laser Engraving'}
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <div className="col-span-full py-12 text-center text-xs text-[var(--text-secondary)]">
                {isAr ? 'جاري تجهيز مجموعة الهدايا المخصصة...' : 'Loading personalized collection...'}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ============================================================ */}
      {/* SHOWCASE SECTION 3: TRENDING PRODUCTS (Horizontal Scrollable Rail) */}
      {/* ============================================================ */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex items-center justify-between pb-4 mb-6 border-b border-[var(--border-color)]">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 text-[11px] font-bold uppercase tracking-wider mb-2">
              <Flame className="h-3.5 w-3.5 text-emerald-600" />
              <span>{isAr ? 'الأكثر طلباً وتريند • اختيار العملاء الأول' : 'Trending & Most Demanded'}</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-main)] tracking-tight">
              {isAr ? 'الهدايا الأكثر طلباً في مصر' : 'Most Popular Gifts in Egypt'}
            </h2>
          </div>

          {/* Navigation Arrows for Horizontal Rail */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleScroll('left')}
              className="w-9 h-9 rounded-full border border-[var(--border-color)] bg-[var(--card-bg)] text-[var(--text-main)] flex items-center justify-center hover:bg-[var(--bg-secondary)] shadow-xs transition-colors cursor-pointer"
              aria-label="Scroll left"
            >
              <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
            </button>
            <button
              type="button"
              onClick={() => handleScroll('right')}
              className="w-9 h-9 rounded-full border border-[var(--border-color)] bg-[var(--card-bg)] text-[var(--text-main)] flex items-center justify-center hover:bg-[var(--bg-secondary)] shadow-xs transition-colors cursor-pointer"
              aria-label="Scroll right"
            >
              <ChevronRight className="h-4 w-4 rtl:rotate-180" />
            </button>
          </div>
        </div>

        {/* Layout 3: Horizontal Snap-Scroll Rail */}
        <div
          ref={scrollRef}
          className="flex gap-4 sm:gap-6 overflow-x-auto pb-4 snap-x snap-mandatory scrollbar-none scroll-smooth"
        >
          {trendingProducts.map((prod) => (
            <div key={prod.id} className="w-[240px] sm:w-[280px] flex-shrink-0 snap-start">
              <ProductCard product={prod} locale={locale} />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
