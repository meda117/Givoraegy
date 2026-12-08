'use client';

import { useState, useEffect, useMemo, Suspense } from 'react';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  SlidersHorizontal,
  ArrowUpDown,
  RotateCcw,
  Printer,
  ChevronDown,
  Layers,
  Tag,
  Check,
  ChevronRight,
  Package,
  Flame,
} from 'lucide-react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { ProductCard } from '@/components/store/product/product-card';
import { ProductGridSkeleton } from '@/components/ui/skeleton';
import { formatPrice, cn, t } from '@/lib/utils';
import type { Locale, SubCategoryConfig, Product } from '@/types';

export interface CategoryPageClientProps {
  title: string;
  description?: string;
  badge?: string;
  mainCategory: string; // slug or id
  mainCategoryId?: string;
  subcategories?: SubCategoryConfig[];
  products?: Product[];
  locale: Locale;
  initialSubcategory?: string;
}

type SortOption = 'featured' | 'newest' | 'price_low' | 'price_high' | 'best_seller';
type PriceRangeOption = 'all' | 'under_300' | '300_600' | '600_1000' | 'above_1000';

function getEffectivePrice(p: any): number {
  if (p.discountedPrice && p.discountedPrice > 0 && p.discountedPrice < p.basePrice) {
    return p.discountedPrice;
  }
  return p.basePrice || 0;
}

function matchesMainCategory(p: any, mainSlug: string, mainId?: string): boolean {
  if (!mainSlug || mainSlug === 'all') return true;
  const mSlug = mainSlug.toLowerCase();
  const pMain = (p.mainCategory || '').toString().toLowerCase();
  const pType = (p.type || p.productType || '').toString().toLowerCase();

  // Explicit mainCategory match
  if (pMain === mSlug || (mainId && pMain === mainId.toLowerCase())) return true;

  // Semantic fallback ONLY when product has no explicit mainCategory assigned
  if (!pMain) {
    if (mSlug === 'gift-boxes') {
      return pType === 'gift_box' || pType === 'gift-box';
    }
    if (mSlug === 'trending-gifts') {
      return pType !== 'gift_box' && pType !== 'gift-box';
    }
  }

  return false;
}

function matchesSubcategory(p: any, subSlug: string, subId?: string): boolean {
  if (!subSlug || subSlug === 'all') return true;
  const targets = [subSlug.toLowerCase()];
  if (subId) targets.push(subId.toLowerCase());

  const catId = (p.categoryId || '').toString().toLowerCase();
  const subCat = (p.subCategory || '').toString().toLowerCase();
  const subSlugVal = (p.subCategorySlug || '').toString().toLowerCase();
  const targetAud = (p.targetAudience || '').toString().toLowerCase();

  // 1. Direct field matches
  for (const t of targets) {
    if (catId === t || subCat === t || subSlugVal === t || targetAud === t) return true;
  }

  // 2. Audience shortcuts (e.g. 'men-boxes' matches 'men', 'women-boxes' matches 'women', 'couples-boxes' matches 'couples')
  if (targetAud) {
    for (const t of targets) {
      if (t.includes('men') && !t.includes('women') && targetAud === 'men') return true;
      if (t.includes('women') && targetAud === 'women') return true;
      if (t.includes('couple') && targetAud === 'couples') return true;
    }
  }

  // 3. Array matches (categoryIds, subcategories)
  if (Array.isArray(p.categoryIds)) {
    for (const t of targets) {
      if (p.categoryIds.some((id: string) => (id || '').toString().toLowerCase() === t)) return true;
    }
  }
  if (Array.isArray(p.subcategories)) {
    for (const t of targets) {
      if (p.subcategories.some((id: string) => (id || '').toString().toLowerCase() === t)) return true;
    }
  }

  return false;
}

function CategoryPageInner({
  title,
  description,
  badge,
  mainCategory,
  mainCategoryId,
  subcategories = [],
  products = [],
  locale,
  initialSubcategory,
}: CategoryPageClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isAr = locale === 'ar';

  // Read subcategory from query parameter: ?category=... or ?sub=...
  const querySub = searchParams.get('category') || searchParams.get('sub');
  const [selectedSubcategory, setSelectedSubcategory] = useState<string>(
    querySub || initialSubcategory || 'all'
  );

  // Sync state if query parameter changes externally
  useEffect(() => {
    if (querySub) {
      setSelectedSubcategory(querySub);
    } else if (initialSubcategory && !querySub) {
      setSelectedSubcategory(initialSubcategory);
    }
  }, [querySub, initialSubcategory]);

  // Filters and Sorting
  const [sortBy, setSortBy] = useState<SortOption>('featured');
  const [priceRange, setPriceRange] = useState<PriceRangeOption>('all');
  const [filterDiscount, setFilterDiscount] = useState<boolean>(false);
  const [filterCustomizable, setFilterCustomizable] = useState<boolean>(false);
  const [filterBestSeller, setFilterBestSeller] = useState<boolean>(false);
  const [showMobileFilters, setShowMobileFilters] = useState<boolean>(false);

  // Products state & loading
  const [rawProducts, setRawProducts] = useState<Product[]>(products || []);
  const [isLoading, setIsLoading] = useState<boolean>(products.length === 0);

  // Subscribe live to published products from Firestore (deleted/draft items disappear immediately)
  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, 'products'),
      (snap) => {
        const live: Product[] = [];
        snap.forEach((docSnap) => {
          const data = docSnap.data() as Product;
          if (data.status === 'published' || !data.status) {
            live.push({ ...(data as object), id: docSnap.id } as Product);
          }
        });
        setRawProducts(live);
        setIsLoading(false);
      },
      (err) => {
        console.warn('Error listening to category products:', err);
        setIsLoading(false);
      }
    );
    return () => unsubscribe();
  }, []);

  // Filter products by Main Category first
  const mainCategoryProducts = useMemo(() => {
    return rawProducts.filter((p) => matchesMainCategory(p, mainCategory, mainCategoryId));
  }, [rawProducts, mainCategory, mainCategoryId]);

  // Subcategory counts
  const subcategoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: mainCategoryProducts.length };
    subcategories.forEach((sub) => {
      counts[sub.slug] = mainCategoryProducts.filter((p) =>
        matchesSubcategory(p, sub.slug, sub.id)
      ).length;
    });
    return counts;
  }, [mainCategoryProducts, subcategories]);

  // Active subcategory entity
  const activeSubcategory = useMemo(() => {
    if (selectedSubcategory === 'all') return null;
    return (
      subcategories.find(
        (s) => s.slug === selectedSubcategory || s.id === selectedSubcategory
      ) || null
    );
  }, [subcategories, selectedSubcategory]);

  // Apply all filters and sorting
  const filteredProducts = useMemo(() => {
    let list = mainCategoryProducts.filter((p) =>
      matchesSubcategory(p, selectedSubcategory, activeSubcategory?.id)
    );

    // Filter by Price Range
    if (priceRange !== 'all') {
      list = list.filter((p) => {
        const price = getEffectivePrice(p);
        if (priceRange === 'under_300') return price < 300;
        if (priceRange === '300_600') return price >= 300 && price <= 600;
        if (priceRange === '600_1000') return price >= 600 && price <= 1000;
        if (priceRange === 'above_1000') return price > 1000;
        return true;
      });
    }

    // Filter by Discounts
    if (filterDiscount) {
      list = list.filter(
        (p) => p.discountedPrice && p.discountedPrice > 0 && p.discountedPrice < p.basePrice
      );
    }

    // Filter by Printable or Engravable (applied only for non-gift-boxes categories like trending gifts)
    const isGiftBoxes = mainCategory === 'gift-boxes' || mainCategoryId === 'gift-boxes';
    if (!isGiftBoxes && filterCustomizable) {
      list = list.filter(
        (p: any) =>
          p.isPrintable ||
          p.isEngravable ||
          p.allowDate ||
          p.type === 'printed' ||
          p.type === 'engraved' ||
          p.productType === 'printed' ||
          p.productType === 'engraved' ||
          (p.customization && p.customization.enabled)
      );
    }

    // Filter by Best Seller
    if (filterBestSeller) {
      list = list.filter(
        (p) => p.isBestSeller || (Array.isArray(p.badges) && p.badges.includes('best_seller'))
      );
    }

    // Sorting
    return [...list].sort((a, b) => {
      if (sortBy === 'price_low') return getEffectivePrice(a) - getEffectivePrice(b);
      if (sortBy === 'price_high') return getEffectivePrice(b) - getEffectivePrice(a);
      if (sortBy === 'newest') {
        const da = new Date(a.createdAt || 0).getTime();
        const db = new Date(b.createdAt || 0).getTime();
        return db - da;
      }
      if (sortBy === 'best_seller') {
        return (b.isBestSeller ? 1 : 0) - (a.isBestSeller ? 1 : 0);
      }
      // 'featured' default
      return (b.isFeatured ? 1 : 0) - (a.isFeatured ? 1 : 0);
    });
  }, [
    mainCategoryProducts,
    selectedSubcategory,
    activeSubcategory,
    priceRange,
    filterDiscount,
    filterCustomizable,
    filterBestSeller,
    sortBy,
  ]);

  // Handle Subcategory Selection & URL Sync
  const handleSelectSubcategory = (subSlug: string) => {
    setSelectedSubcategory(subSlug);
    const params = new URLSearchParams(searchParams.toString());
    if (subSlug === 'all') {
      params.delete('category');
      params.delete('sub');
    } else {
      params.set('category', subSlug);
    }
    const query = params.toString();
    const newUrl = query ? `${pathname}?${query}` : pathname;
    router.replace(newUrl, { scroll: false });
  };

  // Reset All Filters
  const handleResetFilters = () => {
    setSelectedSubcategory('all');
    setPriceRange('all');
    setFilterDiscount(false);
    setFilterCustomizable(false);
    setFilterBestSeller(false);
    setSortBy('featured');
    const params = new URLSearchParams(searchParams.toString());
    params.delete('category');
    params.delete('sub');
    const query = params.toString();
    const newUrl = query ? `${pathname}?${query}` : pathname;
    router.replace(newUrl, { scroll: false });
  };

  const isGiftBoxes = mainCategory === 'gift-boxes' || mainCategoryId === 'gift-boxes';

  const hasActiveFilters =
    selectedSubcategory !== 'all' ||
    priceRange !== 'all' ||
    filterDiscount ||
    (!isGiftBoxes && filterCustomizable) ||
    filterBestSeller ||
    sortBy !== 'featured';

  const visibleSubcategories = subcategories.filter((s) => s.isVisible !== false);

  return (
    <div className="min-h-screen bg-white dark:bg-[#111111] transition-colors pb-24">
      {/* Breadcrumbs & Header Section */}
      <section className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-[#161616]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
          {/* Breadcrumbs */}
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-2 text-xs font-semibold text-neutral-500 dark:text-neutral-400 mb-4"
          >
            <Link
              href={`/${locale}`}
              className="hover:text-black dark:hover:text-white transition-colors"
            >
              {isAr ? 'الرئيسية' : 'Home'}
            </Link>
            <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180 text-neutral-400" />
            <span className={cn(!activeSubcategory && 'text-black dark:text-white font-bold')}>
              {title}
            </span>
            {activeSubcategory && (
              <>
                <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180 text-neutral-400" />
                <span className="text-black dark:text-white font-bold">
                  {activeSubcategory.name?.[locale] || activeSubcategory.name?.ar}
                </span>
              </>
            )}
          </nav>

          {/* Title & Description */}
          <div className="max-w-3xl">
            <div className="flex items-center gap-3 mb-3">
              <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-neutral-950 dark:text-white">
                {activeSubcategory
                  ? activeSubcategory.name?.[locale] || activeSubcategory.name?.ar
                  : title}
              </h1>
              {badge && !activeSubcategory && (
                <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-xs bg-black text-white dark:bg-white dark:text-black">
                  {badge}
                </span>
              )}
            </div>
            {description && (
              <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-300 leading-relaxed font-normal">
                {description}
              </p>
            )}
            <div className="mt-4 flex items-center gap-3 text-xs font-bold text-neutral-500 dark:text-neutral-400">
              <span className="inline-flex items-center gap-1.5 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 px-3 py-1 rounded-xs">
                <Package className="h-3.5 w-3.5" />
                {isAr
                  ? `عرض ${filteredProducts.length} من إجمالي ${mainCategoryProducts.length} منتج`
                  : `Showing ${filteredProducts.length} of ${mainCategoryProducts.length} items`}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content Area */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8">
        {/* Subcategories Horizontal Tabs / Pills */}
        {visibleSubcategories.length > 0 && (
          <div className="mb-6">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-neutral-500 dark:text-neutral-400" />
                <span className="text-xs font-bold text-neutral-700 dark:text-neutral-300 uppercase tracking-wider">
                  {isAr ? 'الأقسام الفرعية' : 'Subcategories'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-hide">
              {/* All tab */}
              <button
                type="button"
                onClick={() => handleSelectSubcategory('all')}
                className={cn(
                  'px-4 py-2 text-xs font-bold rounded-xs transition-all whitespace-nowrap cursor-pointer uppercase tracking-wider flex items-center gap-1.5 active:scale-[0.98]',
                  selectedSubcategory === 'all'
                    ? 'bg-black text-white dark:bg-white dark:text-black shadow-sm'
                    : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700'
                )}
              >
                <span>{isAr ? 'جميع الأقسام' : 'All Items'}</span>
                <span
                  className={cn(
                    'text-[10px] px-1.5 py-0.2 rounded-full font-bold',
                    selectedSubcategory === 'all'
                      ? 'bg-neutral-800 text-white dark:bg-neutral-200 dark:text-black'
                      : 'bg-neutral-200 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300'
                  )}
                >
                  {subcategoryCounts.all ?? 0}
                </span>
              </button>

              {/* Individual Subcategories */}
              {visibleSubcategories.map((sub) => {
                const isSelected =
                  selectedSubcategory === sub.slug || selectedSubcategory === sub.id;
                const count = subcategoryCounts[sub.slug] ?? 0;

                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => handleSelectSubcategory(sub.slug)}
                    className={cn(
                      'px-4 py-2 text-xs font-bold rounded-xs transition-all whitespace-nowrap cursor-pointer uppercase tracking-wider flex items-center gap-1.5 active:scale-[0.98]',
                      isSelected
                        ? 'bg-black text-white dark:bg-white dark:text-black shadow-sm'
                        : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700'
                    )}
                  >
                    <span>{sub.name?.[locale] || sub.name?.ar}</span>
                    <span
                      className={cn(
                        'text-[10px] px-1.5 py-0.2 rounded-full font-bold',
                        isSelected
                          ? 'bg-neutral-800 text-white dark:bg-neutral-200 dark:text-black'
                          : 'bg-neutral-200 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300'
                      )}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Filter and Sort Toolbar — Sleek Mobile-First Layout */}
        <div className="bg-neutral-50/90 dark:bg-[#161616] border border-neutral-200 dark:border-neutral-800 rounded-md p-3 sm:p-4 mb-6 transition-colors space-y-3">
          {/* Top Row on Mobile / Left Side on Desktop: Single-Row Scrollable Filter Chips + Selectors */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Quick Feature Filter Chips — Clean Wrapping so EVERY chip stays 100% readable on mobile */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setFilterDiscount(!filterDiscount)}
                className={cn(
                  'h-8 sm:h-9 px-3 sm:px-3.5 text-[11px] sm:text-xs font-bold rounded-full border transition-all cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap active:scale-[0.98]',
                  filterDiscount
                    ? 'bg-black text-white dark:bg-white dark:text-black border-black dark:border-white shadow-xs'
                    : 'bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700 hover:border-black dark:hover:border-white'
                )}
              >
                <Tag className="h-3.5 w-3.5" />
                <span>{isAr ? 'عروض وتخفيضات' : 'On Sale'}</span>
                {filterDiscount && <Check className="h-3 w-3" />}
              </button>

              <button
                type="button"
                onClick={() => setFilterBestSeller(!filterBestSeller)}
                className={cn(
                  'h-8 sm:h-9 px-3 sm:px-3.5 text-[11px] sm:text-xs font-bold rounded-full border transition-all cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap active:scale-[0.98]',
                  filterBestSeller
                    ? 'bg-black text-white dark:bg-white dark:text-black border-black dark:border-white shadow-xs'
                    : 'bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700 hover:border-black dark:hover:border-white'
                )}
              >
                <Flame className="h-3.5 w-3.5" />
                <span>{isAr ? 'الأكثر طلباً' : 'Best Sellers'}</span>
                {filterBestSeller && <Check className="h-3 w-3" />}
              </button>

              {!isGiftBoxes && (
                <button
                  type="button"
                  onClick={() => setFilterCustomizable(!filterCustomizable)}
                  className={cn(
                    'h-8 sm:h-9 px-3 sm:px-3.5 text-[11px] sm:text-xs font-bold rounded-full border transition-all cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap active:scale-[0.98]',
                    filterCustomizable
                      ? 'bg-black text-white dark:bg-white dark:text-black border-black dark:border-white shadow-xs'
                      : 'bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700 hover:border-black dark:hover:border-white'
                  )}
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>{isAr ? 'طباعة وحفر' : 'Customizable'}</span>
                  {filterCustomizable && <Check className="h-3 w-3" />}
                </button>
              )}

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="h-8 sm:h-9 px-3 text-[11px] sm:text-xs font-bold rounded-full text-red-600 dark:text-red-400 bg-red-500/10 hover:bg-red-500/20 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  title={isAr ? 'إعادة ضبط كل الفلاتر' : 'Reset all filters'}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{isAr ? 'مسح الفلاتر' : 'Reset'}</span>
                </button>
              )}
            </div>

            {/* Price & Sort Controls — Crisp 2-Column Grid on Mobile, Inline on Desktop */}
            <div className="grid grid-cols-2 lg:flex items-center gap-2.5 pt-2.5 lg:pt-0 border-t lg:border-t-0 border-neutral-200/80 dark:border-neutral-800">
              {/* Price Filter */}
              <div className="relative">
                <SlidersHorizontal className="h-3.5 w-3.5 text-neutral-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  value={priceRange}
                  onChange={(e) => setPriceRange(e.target.value as PriceRangeOption)}
                  className="w-full lg:w-auto h-10 ps-8 pe-7 text-xs font-bold rounded-sm border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white hover:border-black dark:hover:border-white focus:outline-none focus:border-black dark:focus:border-white transition-colors cursor-pointer appearance-none"
                  aria-label={isAr ? 'تصفية بالسعر' : 'Price filter'}
                >
                  <option value="all">{isAr ? 'كل الأسعار' : 'All Prices'}</option>
                  <option value="under_300">{isAr ? 'أقل من 300 ج.م' : 'Under 300 EGP'}</option>
                  <option value="300_600">{isAr ? '300 - 600 ج.م' : '300 - 600 EGP'}</option>
                  <option value="600_1000">{isAr ? '600 - 1000 ج.م' : '600 - 1000 EGP'}</option>
                  <option value="above_1000">{isAr ? 'أكثر من 1000 ج.م' : 'Above 1000 EGP'}</option>
                </select>
                <ChevronDown className="h-3.5 w-3.5 text-neutral-400 absolute end-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>

              {/* Sort Dropdown */}
              <div className="relative">
                <ArrowUpDown className="h-3.5 w-3.5 text-neutral-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  className="w-full lg:w-auto h-10 ps-8 pe-7 text-xs font-bold rounded-sm border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white hover:border-black dark:hover:border-white focus:outline-none focus:border-black dark:focus:border-white transition-colors cursor-pointer appearance-none"
                  aria-label={isAr ? 'ترتيب المنتجات' : 'Sort products'}
                >
                  <option value="featured">{isAr ? 'الترتيب: المميز' : 'Sort: Featured'}</option>
                  <option value="newest">{isAr ? 'الأحدث أولاً' : 'Newest'}</option>
                  <option value="price_low">{isAr ? 'الأقل سعراً' : 'Price: Low to High'}</option>
                  <option value="price_high">{isAr ? 'الأعلى سعراً' : 'Price: High to Low'}</option>
                  <option value="best_seller">{isAr ? 'الأكثر طلباً' : 'Best Sellers'}</option>
                </select>
                <ChevronDown className="h-3.5 w-3.5 text-neutral-400 absolute end-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          </div>
        </div>

        {/* Product Grid or Empty State */}
        {isLoading ? (
          <ProductGridSkeleton count={8} />
        ) : filteredProducts.length > 0 ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4 md:gap-6 animate-in fade-in duration-200">
            {filteredProducts.map((product) => (
              <ProductCard key={product.id} product={product} locale={locale} />
            ))}
          </div>
        ) : (
          <div className="py-24 text-center border border-dashed border-neutral-200 dark:border-neutral-800 rounded-sm bg-neutral-50/50 dark:bg-[#161616]">
            <Package className="h-12 w-12 text-neutral-400 dark:text-neutral-600 mx-auto mb-3 stroke-[1.25]" />
            <h3 className="text-lg font-bold text-neutral-900 dark:text-white mb-1">
              {isAr ? 'مفيش منتجات مطابقة للفلاتر اللي اخترتها' : 'No products found matching your filters'}
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-sm mx-auto mb-6">
              {isAr
                ? 'جرب تختار قسم فرعي تاني أو تلغي الفلاتر عشان تشوف كل المنتجات المتاحة'
                : 'Try choosing another subcategory or reset active filters to view all available products.'}
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="px-6 py-2.5 text-xs font-bold uppercase tracking-wider bg-black text-white dark:bg-white dark:text-black rounded-xs hover:opacity-90 transition-opacity cursor-pointer inline-flex items-center gap-2"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{isAr ? 'إعادة ضبط كل الفلاتر' : 'Reset All Filters'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function CategoryPageClient(props: CategoryPageClientProps) {
  return (
    <Suspense
      fallback={
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
          <ProductGridSkeleton count={8} />
        </div>
      }
    >
      <CategoryPageInner {...props} />
    </Suspense>
  );
}
