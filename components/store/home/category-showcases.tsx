'use client';
import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Gift,
  Tag,
  Flame,
  CheckCircle,
  Package,
} from 'lucide-react';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { ProductCard } from '@/components/store/product/product-card';
import { Button } from '@/components/ui/button';
import type { Locale, Product } from '@/types';

interface CategoryShowcasesProps {
  locale: Locale;
  initialProducts?: Product[];
}

function partitionProducts(allInput: Product[]) {
  const all = [...allInput].sort((a: any, b: any) => {
    const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return tb - ta;
  });

  const trending = all.filter((p) => p.isBestSeller || p.isFeatured || p.isNewArrival);
  const nonBoxes = all.filter(
    (p) =>
      p.type !== 'gift_box' &&
      p.type !== 'gift-box' &&
      p.mainCategory !== 'gift-boxes'
  );
  const boxes = all.filter(
    (p) =>
      p.type === 'gift_box' ||
      p.type === 'gift-box' ||
      p.mainCategory === 'gift-boxes' ||
      (p.categoryIds && p.categoryIds.includes('gift-boxes'))
  );

  return {
    trending: (trending.length > 0 ? trending : all).slice(0, 8),
    latest: (nonBoxes.length > 0 ? nonBoxes : all).slice(0, 8),
    boxes: boxes.slice(0, 3),
  };
}

export function CategoryShowcases({ locale, initialProducts }: CategoryShowcasesProps) {
  const isAr = locale === 'ar';
  const hasInitial = Array.isArray(initialProducts) && initialProducts.length > 0;
  const initialPartition = hasInitial ? partitionProducts(initialProducts) : null;

  const [giftBoxProducts, setGiftBoxProducts] = useState<Product[]>(initialPartition?.boxes || []);
  const [latestProducts, setLatestProducts] = useState<Product[]>(initialPartition?.latest || []);
  const [trendingProducts, setTrendingProducts] = useState<Product[]>(initialPartition?.trending || []);
  const [isLoading, setIsLoading] = useState(!hasInitial);

  // Horizontal scroll ref for trending rail
  const scrollRef = useRef<HTMLDivElement>(null);

  // Only fetch client-side if SSR didn't supply initialProducts (eliminates duplicate Firestore download on homepage!)
  useEffect(() => {
    if (hasInitial) return;
    let cancelled = false;
    getDocs(collection(db, 'products'))
      .then((snap) => {
        if (cancelled) return;
        const all: Product[] = [];
        snap.forEach((d) => {
          const data = d.data() as Product;
          if (!data.status || data.status === 'published') {
            all.push({ ...(data as object), id: d.id } as Product);
          }
        });
        const part = partitionProducts(all);
        setTrendingProducts(part.trending);
        setLatestProducts(part.latest);
        setGiftBoxProducts(part.boxes);
        setIsLoading(false);
      })
      .catch((err) => {
        console.warn('Failed to fetch showcase products:', err);
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [hasInitial]);

  const handleScroll = (direction: 'left' | 'right') => {
    if (!scrollRef.current) return;
    const distance = 320;
    const sign = direction === 'left' ? -1 : 1;
    scrollRef.current.scrollBy({ left: distance * sign, behavior: 'smooth' });
  };

  return (
    <div className="space-y-20 py-8">
      {/* ============================================================ */}
      {/* SHOWCASE SECTION 1: TRENDING & MOST DEMANDED PRODUCTS        */}
      {/* ============================================================ */}
      {trendingProducts.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between pb-4 mb-6 border-b border-[var(--border-color)]">
            <div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 text-[11px] font-bold uppercase tracking-wider mb-2">
                <Flame className="h-3.5 w-3.5 text-emerald-600" />
                <span>{isAr ? 'التريند والأكتر طلباً' : 'Trending & Most Demanded'}</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-main)] tracking-tight">
                {isAr ? 'المنتجات الأكتر طلباً في جيفورا' : 'Most Popular Products at Givora'}
              </h2>
            </div>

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
      )}

      {/* ============================================================ */}
      {/* SHOWCASE SECTION 2: LATEST LIFESTYLE & TRENDY ARRIVALS       */}
      {/* ============================================================ */}
      <section className="bg-neutral-50 dark:bg-[#151515] py-16 border-y border-[var(--border-color)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-10 space-y-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-[11px] font-bold uppercase tracking-wider">
              <Tag className="h-3.5 w-3.5" />
              <span>{isAr ? 'وصل حديثاً • تشكيلة متنوعة' : 'New Arrivals • Curated Variety'}</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-main)] tracking-tight">
              {isAr ? 'أحدث المنتجات التريندي في جيفورا' : 'Latest Trendy Products at Givora'}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
              {isAr
                ? 'تشكيلة واسعة ومتجددة من أجدد المنتجات التريندي المختارة بذوق عالي — ليك أو للي بتحبهم'
                : 'A wide, curated selection of the latest trendy products—for yourself or someone special'}
            </p>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6">
            {latestProducts.length > 0 ? (
              latestProducts.map((prod) => (
                <ProductCard key={prod.id} product={prod} locale={locale} />
              ))
            ) : !isLoading ? (
              <div className="col-span-full py-12 text-center text-xs text-[var(--text-secondary)]">
                {isAr ? 'قريباً هنضيف تشكيلة جديدة من المنتجات المميزة...' : 'New trendy products coming soon...'}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {/* ============================================================ */}
      {/* SHOWCASE SECTION 3: DEDICATED GIFT BOXES CORNER              */}
      {/* ============================================================ */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-end justify-between gap-4 mb-8 pb-4 border-b border-[var(--border-color)]">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20 text-[11px] font-bold uppercase tracking-wider mb-2">
              <Gift className="h-3.5 w-3.5" />
              <span>{isAr ? 'قسم بوكسات الهدايا' : 'Gift Boxes Department'}</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-main)] tracking-tight">
              {isAr ? 'بوكسات هدايا جاهزة لكل مناسبة' : 'Ready-to-Give Gift Boxes'}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
              {isAr
                ? 'لو بتدور على هدية جاهزة وشيك، اختار من قسم البوكسات المتنسقة بعناية وتغليف يشرّفك'
                : 'Looking for a ready-to-give present? Explore our curated gift boxes with elegant wrapping'}
            </p>
          </div>

          <Link
            href={`/${locale}/gift-boxes`}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[var(--text-main)] hover:text-amber-600 transition-colors"
          >
            <span>{isAr ? 'شوف كل البوكسات' : 'View All Boxes'}</span>
            <ArrowRight className="h-4 w-4 rtl:rotate-180" />
          </Link>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-5 bg-neutral-900 text-white dark:bg-black rounded-sm p-8 sm:p-10 flex flex-col justify-between relative overflow-hidden shadow-lg border border-neutral-800">
            <div className="absolute top-0 end-0 w-64 h-64 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute bottom-0 start-0 w-64 h-64 bg-white/5 rounded-full blur-3xl pointer-events-none" />

            <div className="relative z-10 space-y-4">
              <span className="text-[10px] font-bold tracking-widest uppercase px-2.5 py-1 rounded-xs bg-white/10 text-white border border-white/20 inline-block">
                {isAr ? 'قسم البوكسات في جيفورا' : 'Givora Gift Boxes'}
              </span>
              <h3 className="text-2xl sm:text-3xl font-extrabold text-white leading-tight">
                {isAr ? 'بوكسات متنسقة وجاهزة تفرح اللي بتحبهم' : 'Curated Gift Boxes Ready for Every Occasion'}
              </h3>
              <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed">
                {isAr
                  ? 'مجموعات متكاملة متنسقة بذوق عالي، بتغليف شيك وكارت إهداء برسالتك توصل لحد باب البيت.'
                  : 'Curated gift sets packaged with elegance and a custom message card delivered to their doorstep.'}
              </p>
            </div>

            <div className="relative z-10 pt-8 space-y-4">
              <div className="flex items-center gap-2 text-xs text-amber-300">
                <CheckCircle className="h-4 w-4" />
                <span>{isAr ? 'توصيل سريع لكل محافظات مصر' : 'Fast nationwide shipping across Egypt'}</span>
              </div>

              <Link href={`/${locale}/gift-boxes`} className="block">
                <Button fullWidth size="lg" className="bg-white text-black hover:bg-neutral-200 font-bold text-xs uppercase tracking-wider">
                  {isAr ? 'استكشف قسم البوكسات' : 'Explore Gift Boxes'}
                </Button>
              </Link>
            </div>
          </div>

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
                  {isAr ? 'قريباً هنضيف تشكيلة جديدة من بوكسات الهدايا' : 'New curated gift boxes coming soon'}
                </p>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
