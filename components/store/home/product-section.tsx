'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { collection, onSnapshot } from 'firebase/firestore';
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
    setIsLoading(true);
    const unsubscribe = onSnapshot(
      collection(db, 'products'),
      (snap) => {
        const live: Product[] = [];
        snap.forEach((docSnap) => {
          const data = docSnap.data() as Product;
          if (data.status === 'published' || !data.status) {
            const matchesCategory =
              !mainCategory ||
              data.mainCategory === mainCategory ||
              (mainCategory === 'gift-boxes' && (data.type === 'gift_box' || data.type === 'gift-box')) ||
              (mainCategory === 'trending-gifts' && data.type !== 'gift_box' && data.type !== 'gift-box');

            const matchesSource =
              source === 'trending' ? true :
              source === 'best_sellers' ? Boolean(data.isBestSeller || (data.badges && data.badges.includes('best_seller'))) :
              source === 'new_arrivals' ? Boolean(data.isNewArrival || (data.badges && data.badges.includes('new'))) :
              source === 'featured' ? Boolean(data.isFeatured || (data.badges && data.badges.includes('featured'))) : true;

            if (matchesCategory && matchesSource) {
              live.push({ ...(data as object), id: docSnap.id } as Product);
            }
          }
        });
        setProducts(live.slice(0, 4));
        setIsLoading(false);
      },
      (err) => {
        console.warn('Error listening to products:', err);
        setProducts([]);
        setIsLoading(false);
      }
    );

    return () => unsubscribe();
  }, [source, mainCategory]);

  if (!isLoading && products.length === 0) {
    return null;
  }

  const href = viewAllHref || `/${locale}/${mainCategory || 'trending-gifts'}`;

  return (
    <div>
      {/* Section header */}
      <div className="flex items-end justify-between mb-8 pb-3 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-950 dark:text-white">
            {title}
          </h2>
        </div>
        <Link
          href={href}
          className="flex items-center gap-1.5 text-sm font-bold text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white transition-colors"
        >
          <span>{locale === 'ar' ? 'شوف الكل' : 'View All'}</span>
          <ArrowRight className="h-4 w-4 rtl:rotate-180" />
        </Link>
      </div>

      {/* Products Grid */}
      {isLoading ? (
        <ProductGridSkeleton count={4} />
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-6">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} locale={locale} />
          ))}
        </div>
      )}
    </div>
  );
}
