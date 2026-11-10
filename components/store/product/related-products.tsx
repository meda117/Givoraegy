'use client';
import { Sparkles } from 'lucide-react';
import { ProductCard } from '@/components/store/product/product-card';
import type { Locale, Product } from '@/types';

interface RelatedProductsProps {
  products: Product[];
  locale: Locale;
}

export function RelatedProducts({ products, locale }: RelatedProductsProps) {
  if (!products || products.length === 0) return null;

  const isAr = locale === 'ar';

  return (
    <section className="py-16 border-t border-[var(--border-color)] bg-[var(--bg-secondary)] transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        {/* Section Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between mb-8 gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xs bg-[var(--card-bg)] border border-[var(--border-color)] mb-2.5">
              <Sparkles className="h-3.5 w-3.5 text-neutral-900 dark:text-white" />
              <span className="text-[11px] font-bold tracking-wider uppercase text-[var(--text-secondary)]">
                {isAr ? 'ترشيحات خاصة' : 'Handpicked For You'}
              </span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-main)]">
              {isAr ? 'ممكن يعجبك كمان' : 'You Might Also Like'}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
              {isAr ? 'هدايا شبه اختياراتك ومن نفس الذوق' : 'Similar curated gifts and personalized picks'}
            </p>
          </div>
        </div>

        {/* Mobile Carousel / Desktop 4-Grid */}
        <div className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
          {products.slice(0, 4).map((p) => (
            <ProductCard key={p.id} product={p} locale={locale} />
          ))}
        </div>

        {/* Mobile Horizontal Scroll */}
        <div className="sm:hidden flex overflow-x-auto gap-4 pb-4 -mx-4 px-4 snap-x snap-mandatory scrollbar-hide">
          {products.slice(0, 4).map((p) => (
            <div key={p.id} className="min-w-[260px] max-w-[280px] flex-shrink-0 snap-start">
              <ProductCard product={p} locale={locale} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
