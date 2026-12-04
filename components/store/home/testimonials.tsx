'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Star, CheckCircle, MapPin, Package, ArrowUpRight } from 'lucide-react';
import { collection, onSnapshot, getDocs, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { formatAbbreviatedName, formatAbbreviatedLocation } from '@/lib/utils';
import type { Locale } from '@/types';

interface HomepageReviewItem {
  id: string;
  customerName: string;
  customerCity?: string;
  rating: number;
  comment: string;
  date: string;
  productId?: string;
  productName?: string;
  productSlug?: string;
  productImage?: string;
}

export function TestimonialsSection({ locale }: { locale: Locale }) {
  const isAr = locale === 'ar';
  const [reviews, setReviews] = useState<HomepageReviewItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [productSlugMap, setProductSlugMap] = useState<Record<string, string>>({});

  // 1. Fetch available products once to build a lookup map (by id and name)
  useEffect(() => {
    async function loadProductsLookup() {
      try {
        const snap = await getDocs(collection(db, 'products'));
        const map: Record<string, string> = {};
        snap.forEach((d) => {
          const data = d.data();
          const slugCandidate =
            typeof data.slug === 'object'
              ? data.slug?.[locale] || data.slug?.ar || data.slug?.en || d.id
              : data.slug || d.id;

          const finalSlug = String(slugCandidate).trim();
          // Map by product document ID
          map[d.id] = finalSlug;
          // Map by Arabic name
          const nameAr = typeof data.name === 'object' ? data.name?.ar : data.name;
          if (nameAr) map[String(nameAr).trim().toLowerCase()] = finalSlug;
          // Map by English name
          const nameEn = typeof data.name === 'object' ? data.name?.en : data.name;
          if (nameEn) map[String(nameEn).trim().toLowerCase()] = finalSlug;
        });
        setProductSlugMap(map);
      } catch (err) {
        console.warn('Failed to load products lookup for reviews:', err);
      }
    }
    loadProductsLookup();
  }, [locale]);

  // 2. Real-time listener: ONLY approved reviews permitted to show on the Homepage
  useEffect(() => {
    const approvedQuery = query(collection(db, 'reviews'), where('status', '==', 'approved'));
    const unsubscribe = onSnapshot(
      approvedQuery,
      (snap) => {
        const homepageApprovedList: HomepageReviewItem[] = [];
        snap.forEach((d) => {
          const data = d.data();
          const isAllowedOnHomepage =
            data.showOnHomepage === true ||
            (data.status === 'approved' && data.isFeatured === true);

          if (isAllowedOnHomepage && data.status !== 'rejected') {
            // Resolve slug cleanly whether it was stored as string or object
            let cleanSlug = '';
            const rawSlug = data.productSlug;
            if (typeof rawSlug === 'string' && rawSlug.trim()) {
              cleanSlug = rawSlug.trim();
            } else if (typeof rawSlug === 'object' && rawSlug !== null) {
              cleanSlug = rawSlug[locale] || rawSlug.ar || rawSlug.en || '';
            }

            homepageApprovedList.push({
              id: d.id,
              customerName: data.customerName || (isAr ? 'عميل جيفورا' : 'Givora Customer'),
              customerCity: data.customerCity || data.location || '',
              rating: Number(data.rating) || 5,
              comment: data.comment || data.body || '',
              date: data.date || '',
              productId: data.productId ? String(data.productId).trim() : '',
              productName: data.productName || '',
              productSlug: cleanSlug,
              productImage: data.productImage || '',
            });
          }
        });

        // Sort latest first and cap at 6 reviews on homepage
        homepageApprovedList.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        setReviews(homepageApprovedList.slice(0, 6));
        setIsLoading(false);
      },
      (err) => {
        console.warn('Homepage reviews listener error:', err);
        setIsLoading(false);
      }
    );

    return () => unsubscribe();
  }, [isAr, locale]);

  // If loading or no approved reviews for homepage exist, don't show an empty section
  if (isLoading || reviews.length === 0) {
    return null;
  }

  return (
    <section className="py-20 px-4 sm:px-6 bg-[var(--bg-secondary)] border-y border-[var(--border-color)]">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="text-center mb-12 space-y-3">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white dark:bg-[#1A1A1A] border border-[var(--border-color)] shadow-xs">
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((s) => (
                <Star key={s} className="h-3.5 w-3.5 fill-[#FBBC04] text-[#FBBC04]" />
              ))}
            </div>
            <span className="text-xs font-bold text-[var(--text-main)]">
              {isAr ? 'تجارب شراء حقيقية من عملائنا في مصر' : 'Authentic Customer Reviews Across Egypt'}
            </span>
          </div>

          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-[var(--text-main)]">
            {isAr ? 'آراء عملائنا' : 'Customer Reviews'}
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] max-w-lg mx-auto font-medium">
            {isAr
              ? 'تجارب حقيقية لعملاء جربوا منتجات جيفورا وجودة خاماتها وتوصيلها السريع'
              : 'Real shopping experiences shared by verified Givora customers'}
          </p>
        </div>

        {/* Reviews Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {reviews.map((rev) => {
            const abbreviatedName = formatAbbreviatedName(rev.customerName);
            const abbreviatedLocation = formatAbbreviatedLocation(rev.customerCity);

            // Determine final clickable product slug or ID
            const targetSlug =
              rev.productSlug ||
              (rev.productId ? productSlugMap[rev.productId] || rev.productId : '') ||
              (rev.productName ? productSlugMap[rev.productName.trim().toLowerCase()] : '');

            const productHref = targetSlug
              ? `/${locale}/products/${encodeURIComponent(targetSlug)}`
              : `/${locale}/trending-gifts`;

            return (
              <div
                key={rev.id}
                className="bg-[var(--card-bg)] rounded-sm p-6 border border-[var(--border-color)] shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow duration-200"
              >
                <div className="space-y-4">
                  {/* Header: Stars + Verified Badge */}
                  <div className="flex items-center justify-between">
                    <div className="flex gap-1">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          className={`h-4 w-4 ${
                            i < rev.rating
                              ? 'fill-[#FBBC04] text-[#FBBC04]'
                              : 'text-neutral-300 dark:text-neutral-700'
                          }`}
                        />
                      ))}
                    </div>
                    <div className="flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      <CheckCircle className="h-3.5 w-3.5" />
                      <span>{isAr ? 'طلب مؤكد' : 'Verified Buyer'}</span>
                    </div>
                  </div>

                  {/* Review Body */}
                  <p className="text-sm text-[var(--text-main)] leading-relaxed font-normal">
                    &ldquo;{rev.comment}&rdquo;
                  </p>
                </div>

                <div className="pt-4 mt-4 border-t border-[var(--border-color)] space-y-3">
                  {/* Author Info: Abbreviated Name + Abbreviated Location */}
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[var(--text-main)]">{abbreviatedName}</span>
                    {abbreviatedLocation && (
                      <span className="text-[var(--text-secondary)] flex items-center gap-1">
                        <MapPin className="h-3 w-3 text-neutral-400" />
                        <span>{abbreviatedLocation}</span>
                      </span>
                    )}
                  </div>

                  {/* Product Snippet Link (Directly opens product page!) */}
                  {rev.productName && (
                    <Link
                      href={productHref}
                      className="group flex items-center justify-between p-2.5 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)] hover:border-black dark:hover:border-white transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {rev.productImage ? (
                          <div className="w-9 h-9 rounded-xs overflow-hidden relative flex-shrink-0 border border-[var(--border-color)] bg-white">
                            <Image
                              src={rev.productImage}
                              alt={rev.productName}
                              fill
                              unoptimized
                              className="object-cover"
                            />
                          </div>
                        ) : (
                          <div className="w-9 h-9 rounded-xs flex items-center justify-center bg-[var(--card-bg)] text-[var(--text-secondary)] flex-shrink-0 border border-[var(--border-color)]">
                            <Package className="h-4 w-4" />
                          </div>
                        )}
                        <div className="truncate">
                          <span className="text-[10px] text-[var(--text-secondary)] block">
                            {isAr ? 'تم تقييم هدية:' : 'Reviewed gift:'}
                          </span>
                          <span className="text-xs font-bold text-[var(--text-main)] truncate block group-hover:underline">
                            {rev.productName}
                          </span>
                        </div>
                      </div>
                      <ArrowUpRight className="h-4 w-4 text-[var(--text-secondary)] group-hover:text-[var(--text-main)] flex-shrink-0 rtl:rotate-90 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
