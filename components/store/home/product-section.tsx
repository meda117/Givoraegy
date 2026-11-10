'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { collection, getDocs, query, where, limit } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { ProductCard } from '@/components/store/product/product-card';
import { ProductGridSkeleton } from '@/components/ui/skeleton';
import type { Locale, MainCategory, Product } from '@/types';

interface ProductSectionProps {
  title: string;
  source: 'trending' | 'best_sellers' | 'new_arrivals' | 'featured';
  locale: Locale;
  mainCategory?: MainCategory;
  viewAllHref?: string;
}

export function ProductSection({ title, source, locale, mainCategory, viewAllHref }: ProductSectionProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isSubscribed = true;

    async function loadProducts() {
      setIsLoading(true);
      try {
        const snap = await getDocs(collection(db, 'products'));
        if (!isSubscribed) return;

        if (!snap.empty) {
          const live: Product[] = [];
          snap.forEach((docSnap) => {
            const data = docSnap.data() as Product;
            if (data.status === 'published' || !data.status) {
              const matchesCategory =
                !mainCategory ||
                data.mainCategory === mainCategory ||
                (mainCategory === 'gift-boxes' && (data.type === 'gift_box' || data.type === 'gift-box')) ||
                (mainCategory === 'trending-gifts' && data.type !== 'gift_box' && data.type !== 'gift-box');
              if (matchesCategory) {
                live.push({ ...(data as object), id: docSnap.id } as Product);
              }
            }
          });

          if (live.length > 0) {
            setProducts(live.slice(0, 4));
            setIsLoading(false);
            return;
          }
        }
      } catch (err) {
        console.warn('Error fetching products:', err);
      }

      if (isSubscribed) {
        setProducts([]);
        setIsLoading(false);
      }
    }

    loadProducts();

    return () => {
      isSubscribed = false;
    };
  }, [source, mainCategory]);

  const href = viewAllHref || `/${locale}/${mainCategory || 'trending-gifts'}`;

  return (
    <div>
      {/* Section header */}
      <div className="flex items-end justify-between mb-8 pb-3 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <h2
            className="text-2xl md:text-3xl font-light text-neutral-950 dark:text-white"
            style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}
          >
            {title}
          </h2>
        </div>
        <Link
          href={href}
          className="flex items-center gap-1.5 text-xs font-semibold text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white transition-colors"
        >
          <span>{locale === 'ar' ? 'شوف الكل' : 'View All'}</span>
          <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
        </Link>
      </div>

      {/* Products Grid */}
      {isLoading ? (
        <ProductGridSkeleton count={4} />
      ) : products.length > 0 ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-6">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} locale={locale} />
          ))}
        </div>
      ) : (
        <div className="py-12 text-center text-xs text-neutral-400">
          {locale === 'ar' ? 'لا توجد هدايا مسجلة حالياً' : 'No gifts registered yet'}
        </div>
      )}
    </div>
  );
}
