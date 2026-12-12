'use client';
import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Gift, Package, ShoppingBag, ArrowUpLeft, Sparkles } from 'lucide-react';
import { getMainCategories, DEFAULT_MAIN_CATEGORIES } from '@/lib/firebase/categories';
import { imagekitPresets } from '@/lib/imagekit/service';
import type { MainCategoryConfig, Locale, Product } from '@/types';

export function CategoryCards({
  locale,
  initialCategories,
  initialProducts,
}: {
  locale: Locale;
  initialCategories?: MainCategoryConfig[];
  initialProducts?: Product[];
}) {
  const isAr = locale === 'ar';
  const [categories, setCategories] = useState<MainCategoryConfig[]>(
    initialCategories && initialCategories.length > 0 ? initialCategories : DEFAULT_MAIN_CATEGORIES
  );

  useEffect(() => {
    if (initialCategories && initialCategories.length > 0) return;
    let cancelled = false;
    getMainCategories().then((cats) => {
      if (!cancelled) {
        const visible = cats.filter((c) => c.isVisible !== false);
        if (visible.length > 0) setCategories(visible);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [initialCategories]);

  // Derive fallback cover images & live product counts synchronously from SSR initialProducts
  const { fallbackImages, countsByCat } = useMemo(() => {
    const map: Record<string, string> = {};
    const counts: Record<string, number> = {};
    for (const data of (initialProducts || []) as any[]) {
      if (data.status && data.status !== 'published') continue;
      const img =
        data.images?.find((i: any) => i.isCover)?.url ||
        data.images?.[0]?.url ||
        data.imageUrl ||
        '';
      const mainKey = (data.mainCategory || '').toString().toLowerCase();
      const pType = (data.productType || data.type || '').toString().toLowerCase();
      const effectiveKey =
        mainKey || (pType === 'gift_box' || pType === 'gift-box' ? 'gift-boxes' : 'trending-gifts');

      counts[effectiveKey] = (counts[effectiveKey] || 0) + 1;
      if (img && !map[effectiveKey]) {
        map[effectiveKey] = img;
      }
    }
    return { fallbackImages: map, countsByCat: counts };
  }, [initialProducts]);

  const gridClass =
    categories.length === 1
      ? 'grid-cols-1 max-w-xs mx-auto'
      : categories.length === 2
      ? 'grid-cols-2 max-w-2xl mx-auto'
      : categories.length === 3
      ? 'grid-cols-2 sm:grid-cols-3 max-w-4xl mx-auto'
      : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4';

  return (
    <div>
      <div className="text-center max-w-2xl mx-auto mb-7 sm:mb-10">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#D4AF37]/15 border border-[#8A6910]/35 text-[#6E5209] dark:border-[#D4AF37]/35 dark:text-[#F0D272] text-[10px] sm:text-[11px] font-extrabold tracking-wider uppercase mb-2.5">
          <Sparkles className="h-3 w-3" />
          <span>{isAr ? 'أقسام جيفورا المختارة' : 'Curated Departments'}</span>
        </div>
        <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-neutral-950 dark:text-white mb-2">
          {isAr ? 'تسوق حسب القسم' : 'Shop by Category'}
        </h2>
        <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400">
          {isAr
            ? 'اختر القسم اللي يناسب ذوقك واستكشف أجدد التشكيلات والعروض الحصرية'
            : 'Explore our curated collections designed for every style and occasion'}
        </p>
      </div>

      <div className={`grid ${gridClass} gap-3.5 sm:gap-5 lg:gap-6`}>
        {categories.map((cat, idx) => {
          const title = cat.name?.[locale] || cat.name?.ar;
          const badge = cat.badge?.[locale] || cat.badge?.ar;
          const slug = (cat.slug || cat.id).toLowerCase();
          const targetHref = `/${locale}/${cat.slug || cat.id}`;
          const coverImage =
            cat.imageUrl ||
            fallbackImages[slug] ||
            fallbackImages[cat.id.toLowerCase()] ||
            '';
          const itemCount = countsByCat[slug] || countsByCat[cat.id.toLowerCase()] || 0;

          const Icon =
            slug === 'gift-boxes'
              ? Gift
              : idx % 2 === 0
              ? ShoppingBag
              : Package;

          return (
            <Link
              key={cat.id}
              href={targetHref}
              className="group relative block rounded-xl overflow-hidden border border-neutral-200/80 dark:border-white/10 bg-neutral-100 dark:bg-[#141416] shadow-xs hover:shadow-2xl hover:border-[#D4AF37]/60 transition-all duration-300 focus:outline-none"
            >
              <div className="relative w-full aspect-[4/5] sm:aspect-square overflow-hidden">
                {coverImage ? (
                  <>
                    <Image
                      src={imagekitPresets.productThumbnail(coverImage)}
                      alt={title}
                      fill
                      quality={75}
                      loading="lazy"
                      sizes="(max-width: 640px) 46vw, (max-width: 1024px) 30vw, 24vw"
                      className="object-cover transition-transform duration-700 ease-out group-hover:scale-108"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/10 group-hover:from-black/80 transition-colors" />
                  </>
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#19191D] via-[#111114] to-[#09090B]">
                    <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/35 flex items-center justify-center text-[#E8C868] shadow-md group-hover:scale-110 transition-transform duration-300">
                      <Icon className="h-6 w-6 sm:h-7 sm:w-7 stroke-[1.6]" />
                    </div>
                  </div>
                )}

                {badge && (
                  <span className="absolute top-2.5 start-2.5 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-black/70 text-[#E8C868] backdrop-blur-md border border-[#D4AF37]/35">
                    {badge}
                  </span>
                )}

                <span className="absolute top-2.5 end-2.5 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white/90 text-neutral-950 flex items-center justify-center shadow-md group-hover:bg-[#D4AF37] transition-all duration-200 group-hover:scale-105">
                  <ArrowUpLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4 ltr:rotate-90" />
                </span>

                {/* Full-Width Bottom Overlay Title + Count (zero clipping on mobile!) */}
                <div className="absolute inset-x-0 bottom-0 p-3 sm:p-4 text-start">
                  <h3 className="text-[13px] sm:text-base font-extrabold text-white line-clamp-2 leading-snug drop-shadow-sm">
                    {title}
                  </h3>
                  {itemCount > 0 && (
                    <p className="text-[10px] sm:text-[11px] font-semibold text-white/80 mt-0.5">
                      {isAr ? `${itemCount} منتج متاح` : `${itemCount} items`}
                    </p>
                  )}
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
