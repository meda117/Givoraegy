'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { ArrowRight, Gift, Sparkles, Package } from 'lucide-react';
import { listenMainCategories, DEFAULT_MAIN_CATEGORIES } from '@/lib/firebase/categories';
import type { MainCategoryConfig, Locale } from '@/types';

export function CategoryCards({ locale }: { locale: Locale }) {
  const isAr = locale === 'ar';
  const [categories, setCategories] = useState<MainCategoryConfig[]>(DEFAULT_MAIN_CATEGORIES);

  useEffect(() => {
    const unsub = listenMainCategories((cats) => {
      const visible = cats.filter((c) => c.isVisible !== false);
      if (visible.length > 0) {
        setCategories(visible);
      }
    });
    return () => unsub();
  }, []);

  return (
    <div>
      <div className="text-center max-w-xl mx-auto mb-10">
        <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-neutral-950 dark:text-white mb-2">
          {isAr ? 'تسوق حسب القسم' : 'Shop by Category'}
        </h2>
        <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-400">
          {isAr
            ? 'اكتشف تشكيلتنا المتنوعة من المنتجات التريندي، الإكسسوارات، المجّات، الطرح، وبوكسات الهدايا'
            : 'Explore our curated collection of trendy lifestyle products, accessories, and gift boxes'}
        </p>
      </div>

      <div className={`grid grid-cols-1 ${categories.length === 1 ? 'max-w-xl mx-auto' : categories.length === 2 ? 'md:grid-cols-2' : 'md:grid-cols-3'} gap-6`}>
        {categories.map((cat, idx) => {
          const title = cat.name?.[locale] || cat.name?.ar;
          const desc = cat.description?.[locale] || cat.description?.ar || (isAr ? 'تشكيلة مميزة من أجدد المنتجات المختارة بذوق عالي' : 'Curated trendy products');
          const badge = cat.badge?.[locale] || cat.badge?.ar || (isAr ? 'تشكيلة مميزة' : 'Featured');
          const targetHref = `/${locale}/${cat.slug || cat.id}`;

          // Choose Gift icon specifically for gift-boxes, otherwise modern store icons
          const Icon = cat.slug === 'gift-boxes' || cat.id === 'gift-boxes' ? Gift : idx % 2 === 0 ? Sparkles : Package;

          return (
            <Link
              key={cat.id}
              href={targetHref}
              className="group relative overflow-hidden rounded-sm p-7 sm:p-9 border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#151515] hover:border-black dark:hover:border-white transition-all duration-200 flex flex-col justify-between min-h-[240px]"
            >
              <div className="flex items-start justify-between">
                <div className="w-12 h-12 rounded-sm bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 flex items-center justify-center text-neutral-900 dark:text-white group-hover:bg-black group-hover:text-white dark:group-hover:bg-white dark:group-hover:text-black transition-colors">
                  <Icon className="h-6 w-6" />
                </div>
                <span className="text-xs font-bold tracking-wider uppercase text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-800 px-3 py-1 rounded-xs bg-white dark:bg-[#1A1A1A]">
                  {badge}
                </span>
              </div>

              <div className="mt-6 space-y-2">
                <h3 className="text-xl sm:text-2xl font-bold text-neutral-950 dark:text-white group-hover:translate-x-0.5 transition-transform">
                  {title}
                </h3>
                <p className="text-sm text-neutral-600 dark:text-neutral-300 max-w-md leading-relaxed line-clamp-2">
                  {desc}
                </p>
                <div className="pt-3 inline-flex items-center gap-2 text-sm font-bold text-neutral-950 dark:text-white">
                  <span>{isAr ? 'اتسوق دلوقتي' : 'Shop Now'}</span>
                  <ArrowRight className="h-4 w-4 group-hover:translate-x-1 rtl:rotate-180 transition-transform" />
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
