'use client';
import { useState, useEffect, useRef } from 'react';
import { useLocale } from 'next-intl';
import { Search as SearchIcon } from 'lucide-react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { Input } from '@/components/ui/input';
import { ProductCard } from '@/components/store/product/product-card';
import { EmptyState } from '@/components/ui/empty-state';
import { trackPixelSearch, trackPixelViewItemList } from '@/lib/marketing/pixels';
import type { Locale, Product } from '@/types';

export default function SearchPage() {
  const rawLocale = useLocale();
  const locale: Locale = rawLocale === 'en' ? 'en' : 'ar';
  const isAr = locale === 'ar';
  const [query, setQuery] = useState('');
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const lastTrackedQueryRef = useRef('');

  // Support deep links from WebSite SearchAction (?q=...)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const qParam = new URLSearchParams(window.location.search).get('q')?.trim();
    if (qParam) setQuery(qParam);
  }, []);

  useEffect(() => {
    setIsLoading(true);
    const unsubscribe = onSnapshot(
      collection(db, 'products'),
      (snap) => {
        const loaded: Product[] = [];
        snap.forEach((docSnap) => {
          const data = docSnap.data() as Product;
          if (data.status === 'published' || !data.status) {
            loaded.push({ ...(data as object), id: docSnap.id } as Product);
          }
        });
        setAllProducts(loaded);
        setIsLoading(false);
      },
      (err) => {
        console.error('Failed to listen products for search:', err);
        setIsLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  const cleanQuery = query.trim().toLowerCase();
  const filtered = cleanQuery
    ? allProducts.filter((p) => {
        const nameAr = p.name?.ar?.toLowerCase() || '';
        const nameEn = p.name?.en?.toLowerCase() || '';
        const descAr = p.shortDescription?.ar?.toLowerCase() || p.description?.ar?.toLowerCase() || '';
        const descEn = p.shortDescription?.en?.toLowerCase() || p.description?.en?.toLowerCase() || '';
        return (
          nameAr.includes(cleanQuery) ||
          nameEn.includes(cleanQuery) ||
          descAr.includes(cleanQuery) ||
          descEn.includes(cleanQuery)
        );
      })
    : allProducts;

  // Debounced Search + ViewItemList tracking across Meta, TikTok & GA4
  useEffect(() => {
    if (isLoading || cleanQuery.length < 2) return;
    if (lastTrackedQueryRef.current === cleanQuery) return;
    const timer = setTimeout(() => {
      lastTrackedQueryRef.current = cleanQuery;
      trackPixelSearch(cleanQuery, filtered.length);
      if (filtered.length > 0) {
        trackPixelViewItemList(
          `Search: ${cleanQuery}`,
          filtered.slice(0, 12).map((p, idx) => ({
            id: p.id,
            name: p.name?.[locale] || p.name?.ar || p.name?.en || (isAr ? 'منتج جيفورا' : 'Givora Product'),
            price:
              p.discountedPrice && p.discountedPrice < p.basePrice
                ? p.discountedPrice
                : p.basePrice,
            category: p.mainCategory || '',
            index: idx,
          }))
        );
      }
    }, 650);
    return () => clearTimeout(timer);
  }, [cleanQuery, filtered, isLoading]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
      <div className="max-w-xl mx-auto mb-10 text-center">
        <h1
          className="text-3xl sm:text-4xl font-light text-[var(--text-main)] mb-3"
          style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}
        >
          {locale === 'ar' ? 'ابحث في منتجات جيفورا' : 'Search Store Products'}
        </h1>
        <p className="text-xs text-[var(--text-secondary)] mb-6">
          {locale === 'ar'
            ? 'ابحث باسم المنتج أو القسم عشان تلاقي اللي بتدور عليه بسرعة'
            : 'Search by product name, category, or style to find what you need'}
        </p>
        <Input
          placeholder={locale === 'ar' ? 'اكتب اسم المنتج اللي بتدور عليه...' : 'Search for products...'}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          leftElement={<SearchIcon className="h-4 w-4" />}
          autoFocus
        />
      </div>

      {isLoading ? (
        <div className="py-20 flex justify-center items-center">
          <div className="w-8 h-8 border-2 border-black dark:border-white border-t-transparent animate-spin rounded-full" />
        </div>
      ) : filtered.length > 0 ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
          {filtered.map((product) => (
            <ProductCard key={product.id} product={product} locale={locale} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<SearchIcon className="h-8 w-8 text-[var(--text-secondary)]" />}
          title={locale === 'ar' ? 'مفيش نتائج مطابقة لبحثك' : 'No results found'}
          description={
            locale === 'ar'
              ? 'جرّب البحث بكلمة تانية أو اتصفح أقسام المتجر عشان تلاقي اللي يعجبك'
              : 'Try different search keywords or browse our store categories'
          }
        />
      )}
    </div>
  );
}
