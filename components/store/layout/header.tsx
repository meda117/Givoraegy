'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { Search, ShoppingBag, Heart, User, Menu, X, Globe, LogOut, Package, ChevronDown, Download } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { GivoraLogo } from '@/components/shared/givora-logo';
import { ThemeSwitcher } from '@/components/shared/theme-switcher';
import { useCartStore } from '@/lib/store/cart';
import { useCustomerAuth } from '@/lib/store/customer-auth-context';
import { usePwa } from '@/lib/store/pwa-context';
import { getMainCategories, DEFAULT_MAIN_CATEGORIES } from '@/lib/firebase/categories';
import type { MainCategoryConfig } from '@/types';
import { cn } from '@/lib/utils';

export function StoreHeader({ initialCategories }: { initialCategories?: MainCategoryConfig[] } = {}) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [mainCategories, setMainCategories] = useState<MainCategoryConfig[]>(
    initialCategories && initialCategories.length > 0 ? initialCategories : DEFAULT_MAIN_CATEGORIES
  );
  const [openDropdownId, setOpenDropdownId] = useState<string | null>(null);
  const [mobileExpandedCatId, setMobileExpandedCatId] = useState<string | null>(null);

  const pathname = usePathname();
  const t = useTranslations('nav');
  const itemCount = useCartStore((state) => state.getItemCount());
  const { customer, openAuthModal, logout } = useCustomerAuth();
  const { isStandalone, isAppInstalled, appFirstOrderPromoEnabled, triggerInstall } = usePwa();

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

  // Detect current locale from pathname
  const locale = pathname.startsWith('/en') ? 'en' : 'ar';
  const otherLocale = locale === 'ar' ? 'en' : 'ar';
  const isAr = locale === 'ar';
  const switchLocalePath = /^\/(ar|en)(?=\/|$)/.test(pathname)
    ? pathname.replace(/^\/(ar|en)(?=\/|$)/, `/${otherLocale}`)
    : `/${otherLocale}${pathname === '/' ? '' : pathname}`;

  return (
    <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#111111]/95 backdrop-blur-sm border-b border-neutral-200 dark:border-neutral-800 transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex items-center h-16 md:h-20 gap-4">
          {/* Mobile menu button */}
          <button
            className="md:hidden p-2 text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            aria-label={isAr ? 'فتح قائمة التنقل' : 'Toggle navigation menu'}
          >
            {isMobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>

          {/* Logo */}
          <Link href={`/${locale}`} className="flex-shrink-0">
            <GivoraLogo className="h-9 md:h-11" />
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-2 lg:gap-3 mx-auto">
            <Link
              href={`/${locale}`}
              className={cn(
                'px-3.5 py-2 text-[14px] lg:text-[15px] font-extrabold transition-all rounded-sm',
                pathname === `/${locale}`
                  ? 'text-black dark:text-white font-black border-b-2 border-black dark:border-white'
                  : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white border-b-2 border-transparent'
              )}
            >
              {t('home')}
            </Link>

            {mainCategories.map((mainCat) => {
              const mainHref = `/${locale}/${mainCat.slug}`;
              const isActive = pathname === mainHref || pathname.startsWith(mainHref + '/');
              const activeSubs = (mainCat.subcategories || []).filter((s) => s.isVisible !== false);
              const hasSubs = activeSubs.length > 0;
              const isDropdownOpen = openDropdownId === mainCat.id;

              return (
                <div
                  key={mainCat.id}
                  className="relative py-2"
                  onMouseEnter={() => hasSubs && setOpenDropdownId(mainCat.id)}
                  onMouseLeave={() => setOpenDropdownId(null)}
                >
                  <Link
                    href={mainHref}
                    className={cn(
                      'px-3.5 py-2 text-[14px] lg:text-[15px] font-extrabold transition-all rounded-sm inline-flex items-center gap-1.5',
                      isActive
                        ? 'text-black dark:text-white font-black border-b-2 border-black dark:border-white'
                        : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white border-b-2 border-transparent'
                    )}
                  >
                    <span>{mainCat.name?.[locale] || mainCat.name?.ar}</span>
                    {hasSubs && (
                      <ChevronDown
                        className={cn(
                          'h-3.5 w-3.5 text-neutral-400 transition-transform duration-200',
                          isDropdownOpen && 'rotate-180 text-black dark:text-white'
                        )}
                      />
                    )}
                  </Link>

                  {/* Subcategories Dropdown */}
                  {hasSubs && isDropdownOpen && (
                    <div className="absolute start-0 top-full mt-0 w-60 bg-white dark:bg-[#1A1A1A] border border-neutral-200 dark:border-neutral-800 rounded-sm shadow-xl py-2 z-50 text-start animate-in fade-in zoom-in-95 duration-150">
                      <div className="px-4 py-1.5 border-b border-neutral-100 dark:border-neutral-800 text-[11px] font-bold text-neutral-400 uppercase tracking-wider">
                        {mainCat.name?.[locale] || mainCat.name?.ar}
                      </div>
                      <div className="py-1">
                        {activeSubs.map((sub) => (
                          <Link
                            key={sub.id}
                            href={`${mainHref}?category=${encodeURIComponent(sub.slug)}`}
                            onClick={() => setOpenDropdownId(null)}
                            className="block px-4 py-2 text-xs font-bold text-neutral-700 dark:text-neutral-300 hover:text-black dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                          >
                            {sub.name?.[locale] || sub.name?.ar}
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          {/* Actions */}
          <div className="flex items-center gap-1 sm:gap-2 ms-auto">
            {/* Desktop-only Install App pill (on mobile, lives cleanly inside the Categories bar & Menu so Cart never clips) */}
            {mounted && !isStandalone && (
              <button
                type="button"
                onClick={() => triggerInstall('store')}
                className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 hover:opacity-90 active:scale-[0.98] text-[11px] font-extrabold transition-all shadow-xs cursor-pointer shrink-0"
                title={isAr ? 'تحميل تطبيق GIVORA' : 'Install GIVORA App'}
              >
                <Download className="h-3.5 w-3.5 text-[#D4AF37] shrink-0" />
                <span>{isAr ? 'حمّل التطبيق' : 'Get App'}</span>
              </button>
            )}

            {/* Theme switcher */}
            <ThemeSwitcher />

            {/* Language switcher */}
            <Link
              href={switchLocalePath}
              className="hidden sm:flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-neutral-700 dark:text-neutral-300 hover:text-black dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors rounded-sm border border-neutral-200 dark:border-neutral-800"
              title={isAr ? 'تغيير اللغة' : 'Change language'}
            >
              <Globe className="h-4 w-4" />
              <span>{otherLocale === 'ar' ? 'عربي' : 'EN'}</span>
            </Link>

            {/* Search */}
            <Link
              href={`/${locale}/search`}
              className="p-2.5 text-neutral-700 dark:text-neutral-300 hover:text-black dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors rounded-full"
              aria-label={t('search')}
            >
              <Search className="h-5 w-5" />
            </Link>

            {/* Wishlist */}
            <Link
              href={`/${locale}/account/wishlist`}
              className="p-2.5 text-neutral-700 dark:text-neutral-300 hover:text-black dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors rounded-full"
              aria-label={t('wishlist')}
            >
              <Heart className="h-5 w-5" />
            </Link>

            {/* Account / Customer Auth */}
            {customer ? (
              <div className="relative">
                <button
                  onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
                  className="flex items-center gap-1.5 p-1 rounded-full hover:ring-2 hover:ring-neutral-300 dark:hover:ring-neutral-700 transition-all cursor-pointer"
                  aria-label={isAr ? 'قائمة حساب المستخدم' : 'User profile menu'}
                >
                  {customer.photoURL && !avatarError ? (
                    <div className="relative h-8 w-8 rounded-full overflow-hidden border border-neutral-300 dark:border-neutral-700">
                      <Image
                        src={customer.photoURL}
                        alt={customer.displayName}
                        fill
                        unoptimized
                        onError={() => setAvatarError(true)}
                        className="object-cover"
                      />
                    </div>
                  ) : (
                    <div className="h-8 w-8 rounded-full bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 flex items-center justify-center text-xs font-bold">
                      {customer.displayName ? customer.displayName.charAt(0).toUpperCase() : 'G'}
                    </div>
                  )}
                </button>

                {/* Dropdown Menu */}
                {isUserMenuOpen && (
                  <div
                    className="absolute end-0 mt-2 w-56 bg-white dark:bg-[#1A1A1A] border border-neutral-200 dark:border-neutral-800 rounded-sm shadow-xl py-2 z-50 text-start animate-in fade-in zoom-in-95 duration-150"
                    onMouseLeave={() => setIsUserMenuOpen(false)}
                  >
                    <div className="px-4 py-2 border-b border-neutral-100 dark:border-neutral-800">
                      <p className="text-xs font-bold text-neutral-900 dark:text-white truncate">
                        {customer.displayName}
                      </p>
                      <p className="text-[11px] text-neutral-500 truncate mt-0.5">
                        {customer.email}
                      </p>
                    </div>

                    <div className="py-1">
                      <Link
                        href={`/${locale}/account`}
                        onClick={() => setIsUserMenuOpen(false)}
                        className="flex items-center gap-2.5 px-4 py-2 text-xs text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                      >
                        <User className="h-4 w-4 text-neutral-500" />
                        <span>{isAr ? 'الملف الشخصي والبيانات' : 'My Profile'}</span>
                      </Link>

                      <Link
                        href={`/${locale}/account?tab=orders`}
                        onClick={() => setIsUserMenuOpen(false)}
                        className="flex items-center gap-2.5 px-4 py-2 text-xs text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                      >
                        <Package className="h-4 w-4 text-neutral-500" />
                        <span>{isAr ? 'سجل طلباتي' : 'My Orders'}</span>
                      </Link>

                      <Link
                        href={`/${locale}/account/wishlist`}
                        onClick={() => setIsUserMenuOpen(false)}
                        className="flex items-center gap-2.5 px-4 py-2 text-xs text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                      >
                        <Heart className="h-4 w-4 text-neutral-500" />
                        <span>{isAr ? 'قائمة المفضلة' : 'Wishlist'}</span>
                      </Link>
                    </div>

                    <div className="pt-1 border-t border-neutral-100 dark:border-neutral-800">
                      <button
                        type="button"
                        onClick={() => {
                          setIsUserMenuOpen(false);
                          logout();
                        }}
                        className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/20 transition-colors cursor-pointer text-start"
                      >
                        <LogOut className="h-4 w-4" />
                        <span>{isAr ? 'تسجيل الخروج' : 'Sign Out'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={openAuthModal}
                className="p-2.5 text-neutral-700 dark:text-neutral-300 hover:text-black dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors rounded-full cursor-pointer"
                aria-label={t('account')}
                title={isAr ? 'تسجيل الدخول' : 'Sign In'}
              >
                <User className="h-5 w-5" />
              </button>
            )}

            {/* Cart */}
            <Link
              href={`/${locale}/cart`}
              className="relative p-2.5 text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors rounded-full"
              aria-label={t('cart')}
            >
              <ShoppingBag className="h-5 w-5" />
              {mounted && itemCount > 0 && (
                <span className="absolute top-1 end-1 h-4 w-4 rounded-full bg-black text-white dark:bg-white dark:text-black text-[10px] font-black flex items-center justify-center animate-in zoom-in-75 duration-200">
                  {itemCount > 99 ? '99+' : itemCount}
                </span>
              )}
            </Link>
          </div>
        </div>
      </div>

      {/* Mobile Menu */}
      {isMobileMenuOpen && (
        <div className="md:hidden border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111111] animate-in slide-in-from-top-2 duration-150">
          <nav className="flex flex-col px-4 py-4 gap-1.5">
            <Link
              href={`/${locale}`}
              onClick={() => setIsMobileMenuOpen(false)}
              className={cn(
                'px-4 py-3 text-base font-bold rounded-sm transition-colors',
                pathname === `/${locale}`
                  ? 'bg-neutral-100 dark:bg-neutral-800 text-black dark:text-white font-black'
                  : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-900'
              )}
            >
              {t('home')}
            </Link>

            {mainCategories.map((mainCat) => {
              const mainHref = `/${locale}/${mainCat.slug}`;
              const activeSubs = (mainCat.subcategories || []).filter((s) => s.isVisible !== false);
              const hasSubs = activeSubs.length > 0;
              const isExpanded = mobileExpandedCatId === mainCat.id;

              return (
                <div key={mainCat.id} className="space-y-1">
                  <div className="flex items-center justify-between">
                    <Link
                      href={mainHref}
                      onClick={() => setIsMobileMenuOpen(false)}
                      className={cn(
                        'flex-1 px-4 py-3 text-base font-bold rounded-sm transition-colors',
                        pathname === mainHref
                          ? 'bg-neutral-100 dark:bg-neutral-800 text-black dark:text-white font-black'
                          : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-900'
                      )}
                    >
                      {mainCat.name?.[locale] || mainCat.name?.ar}
                    </Link>

                    {hasSubs && (
                      <button
                        type="button"
                        onClick={() =>
                          setMobileExpandedCatId(isExpanded ? null : mainCat.id)
                        }
                        className="p-3 text-neutral-500 hover:text-black dark:hover:text-white cursor-pointer"
                        aria-label={isAr ? 'عرض الأقسام الفرعية' : 'Toggle subcategories'}
                      >
                        <ChevronDown
                          className={cn(
                            'h-4 w-4 transition-transform duration-200',
                            isExpanded && 'rotate-180'
                          )}
                        />
                      </button>
                    )}
                  </div>

                  {/* Subcategories (Indented) */}
                  {hasSubs && isExpanded && (
                    <div className="ms-4 ps-3 border-s-2 border-neutral-200 dark:border-neutral-800 space-y-1">
                      {activeSubs.map((sub) => (
                        <Link
                          key={sub.id}
                          href={`${mainHref}?category=${encodeURIComponent(sub.slug)}`}
                          onClick={() => setIsMobileMenuOpen(false)}
                          className="block px-3 py-2 text-xs font-bold text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white rounded-sm"
                        >
                          {sub.name?.[locale] || sub.name?.ar}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 space-y-2">
              {!isStandalone && !isAppInstalled && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    triggerInstall('store');
                  }}
                  className="w-full flex items-center justify-between gap-2 px-4 py-3 rounded-md bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 text-xs font-extrabold cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Download className="h-4 w-4 text-[#D4AF37]" />
                    <span>{isAr ? 'تحميل تطبيق GIVORA' : 'Install GIVORA App'}</span>
                  </span>
                  {appFirstOrderPromoEnabled && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#D4AF37]/20 text-[#E8C868] dark:bg-neutral-950 dark:text-[#D4AF37]">
                      {isAr ? 'شحن مجاني لأول أوردر' : 'Free 1st Shipping'}
                    </span>
                  )}
                </button>
              )}
              <Link
                href={switchLocalePath}
                onClick={() => setIsMobileMenuOpen(false)}
                className="flex items-center gap-2 px-4 py-3 text-sm font-bold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-900 rounded-sm"
              >
                <Globe className="h-4 w-4" />
                <span>{otherLocale === 'ar' ? 'العربية' : 'English'}</span>
              </Link>
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
