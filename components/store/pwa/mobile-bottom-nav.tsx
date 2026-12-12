'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLocale } from 'next-intl';
import { Home, LayoutGrid, ShoppingBag, Truck, User, X, ChevronLeft, Download } from 'lucide-react';
import { useCartStore } from '@/lib/store/cart';
import { usePwa } from '@/lib/store/pwa-context';
import { getMainCategories, DEFAULT_MAIN_CATEGORIES } from '@/lib/firebase/categories';
import type { MainCategoryConfig } from '@/types';

export function MobileBottomNav({ initialCategories }: { initialCategories?: MainCategoryConfig[] } = {}) {
  const pathname = usePathname();
  const nextIntlLocale = useLocale();
  const locale = nextIntlLocale === 'en' || pathname.startsWith('/en') ? 'en' : 'ar';
  const isAr = locale === 'ar';

  const [mounted, setMounted] = useState(false);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [mainCategories, setMainCategories] = useState<MainCategoryConfig[]>(
    initialCategories && initialCategories.length > 0 ? initialCategories : DEFAULT_MAIN_CATEGORIES
  );
  const itemCount = useCartStore((s) => s.getItemCount());
  const { isStandalone, appFirstOrderPromoEnabled, triggerInstall } = usePwa();

  useEffect(() => {
    setMounted(true);
    if (initialCategories && initialCategories.length > 0) return;
    let cancelled = false;
    getMainCategories().then((cats) => {
      if (!cancelled) {
        const visible = cats.filter((c) => c.isVisible !== false);
        if (visible.length > 0) setMainCategories(visible);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [initialCategories]);

  useEffect(() => {
    setCategoriesOpen(false);
  }, [pathname]);

  // Hide bottom bar on checkout & admin routes so action buttons stay unobstructed
  if (pathname.includes('/checkout') || pathname.includes('/admin')) {
    return null;
  }

  const isHome = pathname === `/${locale}` || pathname === `/${locale}/`;
  const isCart = pathname.startsWith(`/${locale}/cart`);
  const isTrack = pathname.startsWith(`/${locale}/track-order`);
  const isAccount = pathname.startsWith(`/${locale}/account`);

  return (
    <>
      {/* Quick Categories Slide-Up Sheet */}
      {categoriesOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden bg-black/60 backdrop-blur-xs flex items-end animate-in fade-in duration-150"
          onClick={() => setCategoriesOpen(false)}
        >
          <div
            className="w-full max-h-[75vh] overflow-y-auto rounded-t-2xl bg-white dark:bg-[#141414] border-t border-neutral-200 dark:border-neutral-800 p-5 pb-8 space-y-4 animate-in slide-in-from-bottom-6 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-neutral-200 dark:border-neutral-800">
              <h3 className="text-sm font-extrabold text-neutral-950 dark:text-white">
                {isAr ? 'تصفح أقسام جيفورا' : 'Browse Givora Categories'}
              </h3>
              <button
                type="button"
                onClick={() => setCategoriesOpen(false)}
                className="p-1.5 rounded-full text-neutral-500 hover:text-black dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800"
                aria-label={isAr ? 'إغلاق' : 'Close'}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              {mainCategories.map((cat) => {
                const subs = (cat.subcategories || []).filter((s) => s.isVisible !== false);
                return (
                  <div key={cat.id} className="rounded-lg border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                    <Link
                      href={`/${locale}/${cat.slug}`}
                      onClick={() => setCategoriesOpen(false)}
                      className="flex items-center justify-between px-4 py-3 bg-neutral-50 dark:bg-neutral-900 font-bold text-sm text-neutral-950 dark:text-white"
                    >
                      <span>{cat.name?.[locale] || cat.name?.ar || cat.name?.en}</span>
                      <ChevronLeft className="h-4 w-4 text-neutral-400 ltr:rotate-180" />
                    </Link>
                    {subs.length > 0 && (
                      <div className="px-3 py-2 flex flex-wrap gap-1.5 bg-white dark:bg-[#141414]">
                        {subs.map((sub) => (
                          <Link
                            key={sub.id}
                            href={`/${locale}/${cat.slug}/${sub.slug}`}
                            onClick={() => setCategoriesOpen(false)}
                            className="text-xs font-semibold px-2.5 py-1 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-950 hover:text-white dark:hover:bg-white dark:hover:text-neutral-950 transition-colors"
                          >
                            {sub.name?.[locale] || sub.name?.ar || sub.name?.en}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              {mounted && !isStandalone && (
                <button
                  type="button"
                  onClick={() => {
                    setCategoriesOpen(false);
                    triggerInstall('store');
                  }}
                  className="w-full mt-2 flex items-center justify-between gap-2 px-4 py-3.5 rounded-lg bg-[#09090B] text-white dark:bg-white dark:text-neutral-950 text-xs font-extrabold cursor-pointer shadow-sm"
                >
                  <span className="flex items-center gap-2">
                    <Download className="h-4 w-4 text-[#D4AF37]" />
                    <span>{isAr ? 'تحميل تطبيق GIVORA' : 'Install GIVORA App'}</span>
                  </span>
                  {appFirstOrderPromoEnabled && (
                    <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#D4AF37]/20 text-[#E8C868] dark:bg-neutral-950 dark:text-[#D4AF37]">
                      {isAr ? 'شحن مجاني لأول أوردر' : 'Free 1st Shipping'}
                    </span>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Fixed Premium Mobile App Bottom Navigation Bar */}
      <nav
        aria-label={isAr ? 'التنقل السريع للتطبيق' : 'App Navigation'}
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-[#0D0D10]/95 backdrop-blur-xl border-t border-neutral-200/80 dark:border-white/10 shadow-[0_-10px_28px_rgba(0,0,0,0.09)] print:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <div className="grid grid-cols-5 h-16 items-center px-1.5">
          {/* 1. Home */}
          <Link
            href={`/${locale}`}
            className={`relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl transition-all ${
              isHome
                ? 'text-neutral-950 dark:text-white font-extrabold'
                : 'text-neutral-500 dark:text-neutral-400'
            }`}
          >
            {isHome && <span className="absolute top-0.5 w-7 h-1 rounded-full bg-[#D4AF37]" />}
            <Home className={`h-5 w-5 ${isHome ? 'stroke-[2.3] text-neutral-950 dark:text-[#E8C868]' : 'stroke-[1.8]'}`} />
            <span className="text-[10px] leading-none">{isAr ? 'الرئيسية' : 'Home'}</span>
          </Link>

          {/* 2. Categories */}
          <button
            type="button"
            onClick={() => setCategoriesOpen((prev) => !prev)}
            className={`relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl transition-all cursor-pointer ${
              categoriesOpen
                ? 'text-neutral-950 dark:text-white font-extrabold'
                : 'text-neutral-500 dark:text-neutral-400'
            }`}
          >
            {categoriesOpen && <span className="absolute top-0.5 w-7 h-1 rounded-full bg-[#D4AF37]" />}
            <LayoutGrid className={`h-5 w-5 ${categoriesOpen ? 'stroke-[2.3] text-neutral-950 dark:text-[#E8C868]' : 'stroke-[1.8]'}`} />
            <span className="text-[10px] leading-none">{isAr ? 'الأقسام' : 'Shop'}</span>
          </button>

          {/* 3. Cart */}
          <Link
            href={`/${locale}/cart`}
            className={`relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl transition-all ${
              isCart
                ? 'text-neutral-950 dark:text-white font-extrabold'
                : 'text-neutral-500 dark:text-neutral-400'
            }`}
          >
            {isCart && <span className="absolute top-0.5 w-7 h-1 rounded-full bg-[#D4AF37]" />}
            <div className="relative">
              <ShoppingBag className={`h-5 w-5 ${isCart ? 'stroke-[2.3] text-neutral-950 dark:text-[#E8C868]' : 'stroke-[1.8]'}`} />
              {mounted && itemCount > 0 && (
                <span className="absolute -top-1.5 -end-2 min-w-[16px] h-4 px-1 rounded-full bg-[#D4AF37] text-neutral-950 text-[10px] font-black flex items-center justify-center leading-none shadow-xs">
                  {itemCount > 99 ? '99+' : itemCount}
                </span>
              )}
            </div>
            <span className="text-[10px] leading-none">{isAr ? 'السلة' : 'Cart'}</span>
          </Link>

          {/* 4. Track Order */}
          <Link
            href={`/${locale}/track-order`}
            className={`relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl transition-all ${
              isTrack
                ? 'text-neutral-950 dark:text-white font-extrabold'
                : 'text-neutral-500 dark:text-neutral-400'
            }`}
          >
            {isTrack && <span className="absolute top-0.5 w-7 h-1 rounded-full bg-[#D4AF37]" />}
            <Truck className={`h-5 w-5 ${isTrack ? 'stroke-[2.3] text-neutral-950 dark:text-[#E8C868]' : 'stroke-[1.8]'}`} />
            <span className="text-[10px] leading-none">{isAr ? 'تتبع طلبك' : 'Track'}</span>
          </Link>

          {/* 5. Account */}
          <Link
            href={`/${locale}/account`}
            className={`relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl transition-all ${
              isAccount
                ? 'text-neutral-950 dark:text-white font-extrabold'
                : 'text-neutral-500 dark:text-neutral-400'
            }`}
          >
            {isAccount && <span className="absolute top-0.5 w-7 h-1 rounded-full bg-[#D4AF37]" />}
            <User className={`h-5 w-5 ${isAccount ? 'stroke-[2.3] text-neutral-950 dark:text-[#E8C868]' : 'stroke-[1.8]'}`} />
            <span className="text-[10px] leading-none">{isAr ? 'حسابي' : 'Account'}</span>
          </Link>
        </div>
      </nav>
    </>
  );
}
