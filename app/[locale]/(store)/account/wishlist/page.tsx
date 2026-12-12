'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { Heart } from 'lucide-react';
import { collection, getDocs, doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ProductCard } from '@/components/store/product/product-card';
import { useWishlistStore } from '@/lib/store/wishlist';
import type { Locale, Product } from '@/types';

export default function WishlistPage() {
  const rawLocale = useLocale();
  const locale: Locale = rawLocale === 'en' ? 'en' : 'ar';
  const isAr = locale === 'ar';
  const [mounted, setMounted] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const itemIds = useWishlistStore((s) => s.itemIds);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;

    if (itemIds.length === 0) {
      setProducts([]);
      setIsLoading(false);
      return;
    }

    async function fetchWishlistProducts() {
      setIsLoading(true);
      try {
        const loaded: Product[] = [];
        for (const id of itemIds) {
          try {
            const snap = await getDoc(doc(db, 'products', id));
            if (snap.exists()) {
              loaded.push({ ...(snap.data() as object), id: snap.id } as Product);
            }
          } catch (err) {
            console.warn(`Error fetching product ${id}:`, err);
          }
        }
        setProducts(loaded);
      } catch (err) {
        console.error('Failed to load wishlist products:', err);
      } finally {
        setIsLoading(false);
      }
    }

    fetchWishlistProducts();
  }, [itemIds, mounted]);

  if (!mounted || isLoading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-20 flex justify-center items-center">
        <div className="w-8 h-8 border-2 border-black dark:border-white border-t-transparent animate-spin rounded-full" />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
      <div className="mb-8">
        <h1
          className="text-3xl font-light text-[var(--text-main)] mb-2"
          style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}
        >
          {isAr ? 'قائمة المفضلة' : 'My Wishlist'}
        </h1>
        <p className="text-xs text-[var(--text-secondary)]">
          {isAr
            ? `عندك ${products.length} ${products.length === 1 ? 'هدية مميزة' : 'هدايا مميزة'} محفوظة في قائمتك`
            : `You have ${products.length} saved gift${products.length === 1 ? '' : 's'}`}
        </p>
      </div>

      {products.length > 0 ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} locale={locale} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Heart className="h-8 w-8 text-[var(--text-secondary)]" />}
          title={isAr ? 'قائمة المفضلة فاضية' : 'Your wishlist is empty'}
          description={
            isAr
              ? 'لسة ما ضفتش أي هدايا لقائمتك المفضلة. تصفح الهدايا واضغط على أيقونة القلب لحفظها.'
              : 'You have not saved any gifts to your wishlist yet. Explore our curated collections and save your favorite pieces.'
          }
          action={
            <Link href={`/${locale}/gift-boxes`}>
              <Button>{isAr ? 'اكتشف الهدايا' : 'Explore Gifts'}</Button>
            </Link>
          }
        />
      )}
    </div>
  );
}
