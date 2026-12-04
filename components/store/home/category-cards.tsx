'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Gift, Package, ShoppingBag, ArrowUpLeft } from 'lucide-react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { listenMainCategories, DEFAULT_MAIN_CATEGORIES } from '@/lib/firebase/categories';
import type { MainCategoryConfig, Locale } from '@/types';

export function CategoryCards({
  locale,
  initialCategories,
}: {
  locale: Locale;
  initialCategories?: MainCategoryConfig[];
}) {
  const isAr = locale === 'ar';
  const [categories, setCategories] = useState<MainCategoryConfig[]>(
    initialCategories && initialCategories.length > 0 ? initialCategories : DEFAULT_MAIN_CATEGORIES
  );
  const [fallbackImages, setFallbackImages] = useState<Record<string, string>>({});

  useEffect(() => {
    const unsub = listenMainCategories((cats) => {
      const visible = cats.filter((c) => c.isVisible !== false);
      if (visible.length > 0) {
        setCategories(visible);
      }
    });
    return () => unsub();
  }, []);

  // Automatically pick a cover photo from the first published product of any category without a custom imageUrl
  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'products'),
      (snap) => {
        const map: Record<string, string> = {};
        snap.forEach((docSnap) => {
          const data = docSnap.data() as any;
          if (data.status && data.status !== 'published') return;
          const img =
            data.images?.find((i: any) => i.isCover)?.url ||
            data.images?.[0]?.url ||
            data.imageUrl ||
            '';
          if (!img) return;
          const mainKey = (data.mainCategory || '').toString().toLowerCase();
          if (mainKey && !map[mainKey]) {
            map[mainKey] = img;
          } else if (!mainKey) {
            const pType = (data.productType || data.type || '').toString().toLowerCase();
            const inferred = pType === 'gift_box' || pType === 'gift-box' ? 'gift-boxes' : 'trending-gifts';
            if (!map[inferred]) map[inferred] = img;
          }
        });
        setFallbackImages(map);
      },
      () => {}
    );
    return () => unsub();
  }, []);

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
      <div className="text-center max-w-xl mx-auto mb-7 sm:mb-10">
        <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-neutral-950 dark:text-white mb-1.5">
          {isAr ? 'تسوق حسب القسم' : 'Shop by Category'}
        </h2>
        <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400">
          {isAr
            ? 'اختر القسم اللي يناسب ذوقك وتصفح أحدث المنتجات مباشرة'
            : 'Choose a category and explore our latest curated products'}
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
              className="group flex flex-col items-center text-center focus:outline-none"
            >
              {/* Chic Visual Card */}
              <div className="relative w-full aspect-square rounded-md overflow-hidden border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-[#171717] shadow-xs group-hover:border-neutral-900 dark:group-hover:border-white group-hover:shadow-lg transition-all duration-300">
                {coverImage ? (
                  <>
                    <Image
                      src={coverImage}
                      alt={title}
                      fill
                      sizes="(max-width: 640px) 48vw, (max-width: 1024px) 30vw, 24vw"
                      className="object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent opacity-80 group-hover:opacity-60 transition-opacity" />
                  </>
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-neutral-100 via-neutral-50 to-neutral-200/70 dark:from-[#1d1d1d] dark:via-[#161616] dark:to-[#111111]">
                    <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-white dark:bg-neutral-800/90 border border-neutral-200 dark:border-neutral-700 flex items-center justify-center text-neutral-900 dark:text-white shadow-sm group-hover:scale-110 transition-transform duration-300">
                      <Icon className="h-6 w-6 sm:h-7 sm:w-7 stroke-[1.6]" />
                    </div>
                  </div>
                )}

                {badge && (
                  <span className="absolute top-2.5 start-2.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-black/70 text-white backdrop-blur-md border border-white/15">
                    {badge}
                  </span>
                )}

                <span className="absolute bottom-2.5 end-2.5 w-8 h-8 rounded-full bg-white/90 dark:bg-black/80 text-neutral-950 dark:text-white flex items-center justify-center opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200 shadow-sm">
                  <ArrowUpLeft className="h-4 w-4 ltr:rotate-90" />
                </span>
              </div>

              {/* Category Name Directly Underneath */}
              <h3 className="mt-2.5 sm:mt-3 text-sm sm:text-base font-extrabold text-neutral-950 dark:text-white group-hover:opacity-75 transition-opacity line-clamp-1 px-1">
                {title}
              </h3>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
