'use client';
import { useState, useEffect, useRef, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Gift,
  Flame,
  Sparkles,
  Truck,
  ShieldCheck,
  Percent,
  ShoppingBag,
  Download,
  CreditCard,
  Crown,
} from 'lucide-react';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { getMainCategories, DEFAULT_MAIN_CATEGORIES } from '@/lib/firebase/categories';
import { usePwa } from '@/lib/store/pwa-context';
import { ProductCard } from '@/components/store/product/product-card';
import { Button } from '@/components/ui/button';
import { formatPrice, calculateDiscount, t } from '@/lib/utils';
import { getPreferredProductSlug } from '@/lib/utils/short-slug';
import { imagekitPresets } from '@/lib/imagekit/service';
import type { Locale, Product, MainCategoryConfig } from '@/types';

interface CategoryShowcasesProps {
  locale: Locale;
  initialProducts?: Product[];
  initialCategories?: MainCategoryConfig[];
}

function belongsToCategory(product: Product, cat: MainCategoryConfig): boolean {
  const catSlug = (cat.slug || cat.id || '').toLowerCase();
  const catId = (cat.id || '').toLowerCase();
  const pMain = ((product as any).mainCategory || '').toString().toLowerCase();
  const pType = ((product as any).productType || product.type || '').toString().toLowerCase();
  const pCatIds = Array.isArray(product.categoryIds)
    ? product.categoryIds.map((x) => String(x || '').toLowerCase())
    : [];

  if (pMain && (pMain === catSlug || pMain === catId)) return true;
  if (pCatIds.includes(catSlug) || pCatIds.includes(catId)) return true;
  if (catSlug === 'gift-boxes' && (pType === 'gift_box' || pType === 'gift-box')) return true;
  if (catSlug === 'trending-gifts' && !pMain && pType !== 'gift_box' && pType !== 'gift-box') return true;
  return false;
}

function HorizontalProductRail({
  products,
  locale,
  darkMode = false,
}: {
  products: Product[];
  locale: Locale;
  darkMode?: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const handleScroll = (dir: 'left' | 'right') => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollBy({ left: dir === 'left' ? -300 : 300, behavior: 'smooth' });
  };

  return (
    <div className="relative">
      <div className="hidden sm:flex items-center gap-2 justify-end mb-4">
        <button
          type="button"
          onClick={() => handleScroll('left')}
          className={`w-9 h-9 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
            darkMode
              ? 'border-white/15 bg-white/5 text-white hover:bg-white/15'
              : 'border-[var(--border-color)] bg-[var(--card-bg)] text-[var(--text-main)] hover:bg-[var(--bg-secondary)]'
          }`}
          aria-label="Scroll left"
        >
          <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
        </button>
        <button
          type="button"
          onClick={() => handleScroll('right')}
          className={`w-9 h-9 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
            darkMode
              ? 'border-white/15 bg-white/5 text-white hover:bg-white/15'
              : 'border-[var(--border-color)] bg-[var(--card-bg)] text-[var(--text-main)] hover:bg-[var(--bg-secondary)]'
          }`}
          aria-label="Scroll right"
        >
          <ChevronRight className="h-4 w-4 rtl:rotate-180" />
        </button>
      </div>

      <div
        ref={scrollRef}
        className="flex gap-3.5 sm:gap-5 overflow-x-auto pb-3 snap-x snap-mandatory scrollbar-none scroll-smooth"
      >
        {products.map((prod) => (
          <div key={prod.id} className="w-[225px] sm:w-[270px] flex-shrink-0 snap-start">
            <ProductCard product={prod} locale={locale} />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Editorial Featured Hero Card used in Layout 0 (Asymmetric Bento Spotlight)
 */
function FeaturedHeroProductTile({ product, locale }: { product: Product; locale: Locale }) {
  const isAr = locale === 'ar';
  const name = t(product.name, locale);
  const shortDesc = t(product.shortDescription, locale);
  const slug = getPreferredProductSlug(product);
  const cover = product.images?.find((i) => i.isCover)?.url || product.images?.[0]?.url || '';
  const hasDiscount = Boolean(product.discountedPrice && product.discountedPrice < product.basePrice);
  const pct = hasDiscount ? calculateDiscount(product.basePrice, product.discountedPrice!) : 0;

  return (
    <Link
      href={`/${locale}/products/${encodeURIComponent(slug)}`}
      prefetch={false}
      className="group relative rounded-xl overflow-hidden border border-neutral-200 dark:border-white/10 bg-[#09090B] min-h-[340px] sm:min-h-[420px] flex flex-col justify-end shadow-lg hover:shadow-2xl transition-all duration-300"
    >
      {cover && (
        <Image
          src={imagekitPresets.productThumbnail(cover)}
          alt={name}
          fill
          sizes="(max-width: 1024px) 100vw, 45vw"
          className="object-cover transition-transform duration-700 group-hover:scale-105"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-black/10" />

      <div className="absolute top-3.5 start-3.5 flex items-center gap-1.5 z-10">
        <span className="px-2.5 py-1 rounded-full bg-[#D4AF37] text-neutral-950 text-[10px] font-black uppercase tracking-wider shadow-sm">
          {isAr ? 'اختيار جيفورا المميز' : 'Editorial Pick'}
        </span>
        {hasDiscount && (
          <span className="px-2.5 py-1 rounded-full bg-red-600 text-white text-[10px] font-black shadow-sm">
            -{pct}%
          </span>
        )}
      </div>

      <div className="relative z-10 p-5 sm:p-6 space-y-2.5 text-white">
        <h3 className="text-xl sm:text-2xl font-extrabold leading-snug line-clamp-2 drop-shadow-sm">
          {name}
        </h3>
        {shortDesc && (
          <p className="text-xs text-white/80 line-clamp-2 leading-relaxed">{shortDesc}</p>
        )}
        <div className="pt-2 flex items-center justify-between gap-3">
          <div className="flex items-baseline gap-2">
            <span className="text-xl sm:text-2xl font-black text-[#E8C868]">
              {formatPrice(hasDiscount ? product.discountedPrice! : product.basePrice, 'EGP', locale)}
            </span>
            {hasDiscount && (
              <span className="text-xs text-white/60 line-through font-semibold">
                {formatPrice(product.basePrice, 'EGP', locale)}
              </span>
            )}
          </div>
          <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white text-neutral-950 text-xs font-extrabold group-hover:bg-[#D4AF37] transition-colors shadow-md">
            <ShoppingBag className="h-3.5 w-3.5" />
            <span>{isAr ? 'اطلب الآن' : 'Shop Now'}</span>
          </span>
        </div>
      </div>
    </Link>
  );
}

export function CategoryShowcases({
  locale,
  initialProducts,
  initialCategories,
}: CategoryShowcasesProps) {
  const isAr = locale === 'ar';
  const { isStandalone, appFirstOrderPromoEnabled, triggerInstall } = usePwa();
  const hasInitialProducts = Array.isArray(initialProducts) && initialProducts.length > 0;

  const [allProducts, setAllProducts] = useState<Product[]>(initialProducts || []);
  const [categories, setCategories] = useState<MainCategoryConfig[]>(
    initialCategories && initialCategories.length > 0 ? initialCategories : DEFAULT_MAIN_CATEGORIES
  );
  const [isLoading, setIsLoading] = useState(!hasInitialProducts);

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

  useEffect(() => {
    if (hasInitialProducts) return;
    let cancelled = false;
    getDocs(collection(db, 'products'))
      .then((snap) => {
        if (cancelled) return;
        const list: Product[] = [];
        snap.forEach((d) => {
          const data = d.data() as Product;
          if (!data.status || data.status === 'published') {
            list.push({ ...(data as object), id: d.id } as Product);
          }
        });
        setAllProducts(list);
        setIsLoading(false);
      })
      .catch(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [hasInitialProducts]);

  const { sortedProducts, trendingProducts, discountedProducts, categoryBlocks } = useMemo(() => {
    const sorted = [...allProducts].sort((a: any, b: any) => {
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return tb - ta;
    });

    const trending = sorted.filter((p) => p.isBestSeller || p.isFeatured || p.isNewArrival);
    const discounted = sorted.filter((p) => p.discountedPrice && p.discountedPrice < p.basePrice);

    const blocks = categories
      .map((cat) => {
        const items = sorted.filter((p) => belongsToCategory(p, cat));
        return { cat, items };
      })
      .filter((b) => b.items.length > 0);

    return {
      sortedProducts: sorted,
      trendingProducts: (trending.length > 0 ? trending : sorted).slice(0, 8),
      discountedProducts: discounted.slice(0, 4),
      categoryBlocks: blocks,
    };
  }, [allProducts, categories]);

  const firstCategoryHref = categories[0]
    ? `/${locale}/${categories[0].slug || categories[0].id}`
    : `/${locale}/trending-gifts`;

  return (
    <div className="space-y-16 sm:space-y-20 pb-10">
      {/* ============================================================ */}
      {/* 1. LUXURY VALUE & TRUST BAR                                  */}
      {/* ============================================================ */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          {[
            {
              icon: Truck,
              title: isAr ? 'توصيل سريع لكل مصر' : 'Fast Egypt Delivery',
              sub: isAr ? 'لحد باب البيت في أسرع وقت' : 'Doorstep shipping nationwide',
            },
            {
              icon: Gift,
              title: isAr ? 'تغليف شيك للهدايا' : 'Signature Packaging',
              sub: isAr ? 'كارت إهداء وتغليف يشرّفك' : 'Gift-ready luxury wrap',
            },
            {
              icon: CreditCard,
              title: isAr ? 'دفع مرن وآمن' : 'Flexible Payment',
              sub: isAr ? 'عند الاستلام أو إنستاباي' : 'COD & InstaPay',
            },
            {
              icon: ShieldCheck,
              title: isAr ? 'ضمان جودة واستبدال' : 'Quality Guarantee',
              sub: isAr ? 'منتجات مختارة بعناية' : 'Curated & checked',
            },
          ].map((perk, idx) => {
            const Icon = perk.icon;
            return (
              <div
                key={idx}
                className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3 p-3 sm:p-4 rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] shadow-xs"
              >
                <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg bg-neutral-950 text-[#E8C868] dark:bg-white/10 border border-[#D4AF37]/30 flex items-center justify-center shrink-0">
                  <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-extrabold text-[var(--text-main)] leading-snug">
                    {perk.title}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)] leading-snug mt-0.5">
                    {perk.sub}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ============================================================ */}
      {/* 2. TRENDING & MOST DEMANDED RUNWAY                           */}
      {/* ============================================================ */}
      {trendingProducts.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 mb-5 border-b border-[var(--border-color)]">
            <div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-950 dark:bg-[#D4AF37]/15 dark:text-[#F0D272] border border-amber-400/50 dark:border-[#D4AF37]/35 text-[11px] font-extrabold uppercase tracking-wider mb-2">
                <Flame className="h-3.5 w-3.5" />
                <span>{isAr ? 'التريند والأكثر مبيعاً' : 'Trending Now'}</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-main)] tracking-tight">
                {isAr ? 'الأكثر طلباً في جيفورا' : 'Most Demanded at Givora'}
              </h2>
            </div>
            <Link
              href={firstCategoryHref}
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold text-[var(--text-main)] hover:text-[#B59224] transition-colors"
            >
              <span>{isAr ? 'تصفح كل التريند' : 'Explore All'}</span>
              <ArrowRight className="h-4 w-4 rtl:rotate-180" />
            </Link>
          </div>

          <HorizontalProductRail products={trendingProducts} locale={locale} />
        </section>
      )}

      {/* ============================================================ */}
      {/* 3. HIGH-CONVERTING PROMOTIONAL EDITORIAL CAMPAIGN AD #1      */}
      {/* ============================================================ */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="relative overflow-hidden rounded-2xl bg-[#09090B] text-white border border-[#D4AF37]/30 p-6 sm:p-10 shadow-2xl">
          <div className="absolute -top-24 -end-24 w-72 h-72 rounded-full bg-[#D4AF37]/20 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 -start-24 w-72 h-72 rounded-full bg-white/5 blur-3xl pointer-events-none" />

          <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-8 space-y-3.5">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#E8C868] text-[11px] font-extrabold uppercase tracking-wider">
                <Crown className="h-3.5 w-3.5" />
                <span>{isAr ? 'تشكيلة جيفورا الحصرية' : 'GIVORA Signature Edit'}</span>
              </div>
              <h3 className="text-2xl sm:text-4xl font-extrabold leading-tight tracking-tight">
                {isAr
                  ? 'تفاصيل شيك تفرق في إطلالتك وهديتك.. بأسعار استثنائية'
                  : 'Elevated pieces & gifts designed to stand out'}
              </h3>
              <p className="text-xs sm:text-sm text-neutral-300 max-w-2xl leading-relaxed">
                {isAr
                  ? 'اكتشف أقسام جيفورا المتنوعة — كل قطعة مختارة بعناية وجودة عالية، بتغليف فاخر وتوصيل سريع لحد باب البيت في كل محافظات مصر.'
                  : 'Discover curated categories crafted with attention to detail and delivered fast across Egypt.'}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {categories.slice(0, 4).map((c) => (
                  <Link
                    key={c.id}
                    href={`/${locale}/${c.slug || c.id}`}
                    className="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-[#D4AF37] hover:text-neutral-950 border border-white/15 text-xs font-bold transition-all"
                  >
                    {c.name?.[locale] || c.name?.ar}
                  </Link>
                ))}
              </div>
            </div>

            <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col gap-2.5 lg:items-end">
              <Link href={firstCategoryHref} className="w-full lg:w-auto">
                <Button
                  size="lg"
                  className="w-full lg:w-auto bg-white text-neutral-950 hover:bg-[#E8C868] font-extrabold text-xs sm:text-sm px-7 rounded-xl shadow-lg"
                >
                  <span>{isAr ? 'استكشف العروض الآن' : 'Explore Offers Now'}</span>
                  <ArrowRight className="h-4 w-4 ms-2 rtl:rotate-180" />
                </Button>
              </Link>
              {!isStandalone && appFirstOrderPromoEnabled && (
                <button
                  type="button"
                  onClick={() => triggerInstall('store')}
                  className="w-full lg:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-[#D4AF37]/40 text-[#E8C868] text-xs font-extrabold cursor-pointer transition-colors"
                >
                  <Download className="h-4 w-4" />
                  <span>{isAr ? 'حمّل التطبيق وخد شحن مجاني لأول أوردر' : 'Install App for Free 1st Shipping'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================ */}
      {/* 4. DYNAMIC DISTINCT-LAYOUT PER-CATEGORY EDITORIAL SHOWCASES  */}
      {/* Each visible category renders in its OWN distinct layout!    */}
      {/* ============================================================ */}
      {categoryBlocks.map(({ cat, items }, blockIdx) => {
        const catTitle = cat.name?.[locale] || cat.name?.ar || '';
        const catDesc = cat.description?.[locale] || cat.description?.ar || '';
        const catBadge = cat.badge?.[locale] || cat.badge?.ar || (isAr ? 'تشكيلة مختارة' : 'Curated');
        const catHref = `/${locale}/${cat.slug || cat.id}`;
        const subs = (cat.subcategories || []).filter((s) => s.isVisible !== false).slice(0, 5);
        const layoutStyle = blockIdx % 4;
        const posterImg =
          cat.imageUrl ||
          items[0]?.images?.find((i) => i.isCover)?.url ||
          items[0]?.images?.[0]?.url ||
          '';

        // STYLE 0: ASYMMETRIC BENTO SPOTLIGHT (1 oversized hero card + sleek grid)
        if (layoutStyle === 0) {
          const heroProd = items[0];
          const gridProds = items.slice(1, 5);
          return (
            <section key={cat.id} className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-[var(--border-color)]">
                <div>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 text-[10px] font-extrabold uppercase tracking-wider mb-2">
                    <Sparkles className="h-3 w-3 text-[#D4AF37]" />
                    <span>{catBadge}</span>
                  </span>
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-main)] tracking-tight">
                    {catTitle}
                  </h2>
                  {catDesc && (
                    <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1 max-w-2xl">
                      {catDesc}
                    </p>
                  )}
                </div>
                <Link
                  href={catHref}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[var(--border-color)] bg-[var(--card-bg)] hover:bg-neutral-950 hover:text-white dark:hover:bg-white dark:hover:text-neutral-950 text-xs font-extrabold transition-colors self-start sm:self-auto"
                >
                  <span>{isAr ? `عرض كل ${catTitle}` : `All ${catTitle}`}</span>
                  <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
                </Link>
              </div>

              {subs.length > 0 && (
                <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
                  {subs.map((sub) => (
                    <Link
                      key={sub.id}
                      href={`/${locale}/${cat.slug || cat.id}/${sub.slug}`}
                      className="px-3.5 py-1.5 rounded-full border border-[var(--border-color)] bg-[var(--card-bg)] hover:border-neutral-950 dark:hover:border-white text-xs font-bold text-[var(--text-main)] whitespace-nowrap transition-colors"
                    >
                      {sub.name?.[locale] || sub.name?.ar}
                    </Link>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
                <div className="lg:col-span-5 flex flex-col">
                  <FeaturedHeroProductTile product={heroProd} locale={locale} />
                </div>
                <div className="lg:col-span-7 grid grid-cols-2 gap-3.5 sm:gap-4">
                  {(gridProds.length > 0 ? gridProds : items.slice(0, 4)).map((prod) => (
                    <ProductCard key={prod.id} product={prod} locale={locale} />
                  ))}
                </div>
              </div>
            </section>
          );
        }

        // STYLE 1: DARK OBSIDIAN VIP GALLERY (Dramatic #09090B dark gold full-width section)
        if (layoutStyle === 1) {
          return (
            <section
              key={cat.id}
              className="relative overflow-hidden bg-[#09090B] text-white py-14 sm:py-16 border-y border-white/10"
            >
              <div className="absolute top-0 end-0 w-96 h-96 bg-[#D4AF37]/10 rounded-full blur-3xl pointer-events-none" />
              <div className="max-w-7xl mx-auto px-4 sm:px-6 relative z-10 space-y-7">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-white/10">
                  <div>
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#E8C868] text-[10px] font-extrabold uppercase tracking-wider mb-2">
                      <Gift className="h-3.5 w-3.5" />
                      <span>{catBadge}</span>
                    </span>
                    <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
                      {catTitle}
                    </h2>
                    {catDesc && (
                      <p className="text-xs sm:text-sm text-neutral-300 mt-1.5 max-w-2xl">
                        {catDesc}
                      </p>
                    )}
                  </div>
                  <Link
                    href={catHref}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-white text-neutral-950 hover:bg-[#E8C868] text-xs font-extrabold transition-colors self-start sm:self-auto shadow-md"
                  >
                    <span>{isAr ? `استكشف ${catTitle}` : `Explore ${catTitle}`}</span>
                    <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
                  </Link>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5 sm:gap-5">
                  {items.slice(0, 4).map((prod) => (
                    <ProductCard key={prod.id} product={prod} locale={locale} />
                  ))}
                </div>
              </div>
            </section>
          );
        }

        // STYLE 2: SPLIT CAMPAIGN POSTER + CURATED PRODUCT SHOWCASE
        if (layoutStyle === 2) {
          return (
            <section key={cat.id} className="max-w-7xl mx-auto px-4 sm:px-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-stretch">
                {/* Campaign Editorial Poster */}
                <div className="lg:col-span-4 relative rounded-2xl overflow-hidden bg-neutral-950 text-white p-7 sm:p-8 flex flex-col justify-between min-h-[320px] shadow-xl border border-neutral-800">
                  {posterImg && (
                    <Image
                      src={imagekitPresets.productThumbnail(posterImg)}
                      alt={catTitle}
                      fill
                      sizes="(max-width: 1024px) 100vw, 33vw"
                      className="object-cover opacity-40"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black via-black/70 to-black/30" />

                  <div className="relative z-10 space-y-3">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#D4AF37]/20 border border-[#D4AF37]/40 text-[#E8C868] text-[10px] font-extrabold uppercase tracking-wider">
                      {catBadge}
                    </span>
                    <h2 className="text-2xl sm:text-3xl font-extrabold leading-tight">
                      {catTitle}
                    </h2>
                    <p className="text-xs sm:text-sm text-neutral-200 leading-relaxed">
                      {catDesc ||
                        (isAr
                          ? 'تشكيلة مختارة بأعلى ذوق وجودة — اطلب دلوقتي وتوصيل سريع لكل محافظات مصر.'
                          : 'Curated pieces with premium quality and fast nationwide delivery.')}
                    </p>
                  </div>

                  <div className="relative z-10 pt-6 space-y-3">
                    {subs.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {subs.slice(0, 3).map((sub) => (
                          <Link
                            key={sub.id}
                            href={`/${locale}/${cat.slug || cat.id}/${sub.slug}`}
                            className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-bold text-white border border-white/15"
                          >
                            {sub.name?.[locale] || sub.name?.ar}
                          </Link>
                        ))}
                      </div>
                    )}
                    <Link href={catHref} className="block">
                      <Button
                        fullWidth
                        size="lg"
                        className="bg-white text-neutral-950 hover:bg-[#E8C868] font-extrabold text-xs rounded-xl"
                      >
                        <span>{isAr ? `تسوق قسم ${catTitle}` : `Shop ${catTitle}`}</span>
                        <ArrowRight className="h-4 w-4 ms-1.5 rtl:rotate-180" />
                      </Button>
                    </Link>
                  </div>
                </div>

                {/* Curated Products Beside Poster */}
                <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-3 gap-3.5 sm:gap-4">
                  {items.slice(0, 6).map((prod) => (
                    <ProductCard key={prod.id} product={prod} locale={locale} />
                  ))}
                </div>
              </div>
            </section>
          );
        }

        // STYLE 3: SLEEK HORIZONTAL LOOKBOOK RUNWAY CAROUSEL
        return (
          <section
            key={cat.id}
            className="bg-neutral-50/80 dark:bg-[#131316] py-12 sm:py-14 border-y border-[var(--border-color)]"
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#B59224] dark:text-[#E8C868] block mb-1">
                    {catBadge}
                  </span>
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-main)] tracking-tight">
                    {catTitle}
                  </h2>
                </div>
                <Link
                  href={catHref}
                  className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold text-[var(--text-main)] hover:text-[#B59224] transition-colors"
                >
                  <span>{isAr ? 'شوف القسم بالكامل' : 'View Full Collection'}</span>
                  <ArrowRight className="h-4 w-4 rtl:rotate-180" />
                </Link>
              </div>
              <HorizontalProductRail products={items.slice(0, 8)} locale={locale} />
            </div>
          </section>
        );
      })}

      {/* ============================================================ */}
      {/* 5. FLASH OFFERS & DISCOUNTS CORNER (AUTO-SHOWN WHEN ACTIVE)  */}
      {/* ============================================================ */}
      {discountedProducts.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-[var(--border-color)]">
            <div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-600/12 text-red-600 dark:text-red-400 border border-red-500/25 text-[11px] font-extrabold uppercase tracking-wider mb-2">
                <Percent className="h-3.5 w-3.5" />
                <span>{isAr ? 'عروض لفترة محدودة' : 'Limited-Time Offers'}</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-main)] tracking-tight">
                {isAr ? 'أقوى الخصومات والعروض اليوم' : 'Hot Deals & Special Discounts'}
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5 sm:gap-5">
            {discountedProducts.map((prod) => (
              <ProductCard key={prod.id} product={prod} locale={locale} />
            ))}
          </div>
        </section>
      )}

      {/* Fallback if catalog is empty */}
      {!isLoading && sortedProducts.length === 0 && (
        <section className="max-w-3xl mx-auto px-4 py-12 text-center text-xs text-[var(--text-secondary)]">
          {isAr ? 'قريباً هنضيف تشكيلة جديدة من منتجات جيفورا المميزة...' : 'New Givora products coming soon...'}
        </section>
      )}
    </div>
  );
}
