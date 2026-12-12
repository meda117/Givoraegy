'use client';
import { useState, useEffect } from 'react';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { useLocale } from 'next-intl';
import { Download, X, Share, PlusSquare, Truck, CheckCircle2, MoreVertical, Smartphone } from 'lucide-react';
import { usePwa } from '@/lib/store/pwa-context';

// Versioned key (v2) so returning visitors who dismissed the old PWA banner immediately see the new Native Android App!
const DISMISS_KEY = 'givora_apk_install_prompt_v2_dismissed_at';
const DISMISS_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export function AppInstallPrompt() {
  const pathname = usePathname();
  const nextIntlLocale = useLocale();
  const locale = nextIntlLocale === 'en' || pathname.startsWith('/en') ? 'en' : 'ar';
  const isAr = locale === 'ar';
  const isHiddenPath = pathname.includes('/admin') || pathname.includes('/auth');

  const {
    isStandalone,
    isAndroid,
    isIOS,
    isAppInstalled,
    storeApkDownloadUrl,
    adminApkDownloadUrl,
    appFirstOrderPromoEnabled,
    triggerInstall,
    installGuideMode,
    closeInstallGuide,
  } = usePwa();

  const [showCard, setShowCard] = useState(false);

  // Show the sleek floating install offer card after entering storefront (never on /admin or /auth)
  useEffect(() => {
    if (isHiddenPath || isStandalone || isAppInstalled) {
      setShowCard(false);
      return;
    }

    // Clear any stale legacy dismiss flag from the old PWA version
    try {
      localStorage.removeItem('givora_install_prompt_dismissed_at');
      localStorage.removeItem('givora_has_installed_app');
    } catch {}

    try {
      const dismissedAt = Number(localStorage.getItem(DISMISS_KEY) || '0');
      if (dismissedAt && Date.now() - dismissedAt < DISMISS_TTL_MS) {
        return;
      }
    } catch {}

    // Defer showing the floating install prompt until user scrolls or after initial load settles
    // (keeps initial LCP & Speed Index clean without covering the hero on mobile!)
    let shown = false;
    const reveal = () => {
      if (shown) return;
      shown = true;
      setShowCard(true);
    };

    const onScroll = () => {
      if (window.scrollY > 260) {
        reveal();
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    const timer = setTimeout(reveal, 6500);

    return () => {
      window.removeEventListener('scroll', onScroll);
      clearTimeout(timer);
    };
  }, [isHiddenPath, isStandalone, isAppInstalled]);

  const handleDismiss = () => {
    setShowCard(false);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {}
  };

  const handleInstallClick = async () => {
    const result = await triggerInstall('store');
    if (result === 'accepted') {
      setShowCard(false);
    }
  };

  const isAdminGuide = installGuideMode === 'admin';

  return (
    <>
      {/* 1. Sleek Luxury Floating Install Card (appears on storefront browsers only) */}
      {showCard && !isHiddenPath && !isStandalone && !isAppInstalled && (
        <div
          role="dialog"
          aria-label={isAr ? 'تحميل تطبيق جيفورا' : 'Install Givora App'}
          className="fixed bottom-20 md:bottom-6 start-3 end-3 sm:end-auto sm:start-6 sm:w-[376px] z-50 print:hidden animate-in fade-in slide-in-from-bottom-4 duration-300"
        >
          <div className="relative rounded-xl bg-[#09090B]/95 text-white border border-white/15 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.65)] backdrop-blur-xl p-4 overflow-hidden">
            {/* Subtle top gold hairline accent */}
            <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-[#D4AF37] to-transparent opacity-80" />

            <button
              type="button"
              onClick={handleDismiss}
              aria-label={isAr ? 'إغلاق' : 'Dismiss'}
              className="absolute top-3 end-3 p-1 rounded-full text-neutral-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-start gap-3.5 pe-6">
              <div className="relative w-12 h-12 rounded-xl overflow-hidden border border-white/15 shrink-0 shadow-md">
                <Image src="/icon-192.png" alt="GIVORA App" fill className="object-cover" />
              </div>

              <div className="flex-1 min-w-0 space-y-1">
                {appFirstOrderPromoEnabled && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-[#E8C868] bg-[#D4AF37]/15 border border-[#D4AF37]/30 px-2 py-0.5 rounded-full">
                    <Truck className="h-3 w-3" />
                    <span>{isAr ? 'شحن مجاني لأول أوردر' : 'Free Shipping on 1st Order'}</span>
                  </span>
                )}
                <h3 className="text-sm font-extrabold text-white leading-snug">
                  {isAr ? 'حمّل تطبيق GIVORA على موبايلك' : 'Install the GIVORA App'}
                </h3>
                <p className="text-[11px] text-neutral-300 leading-relaxed">
                  {appFirstOrderPromoEnabled
                    ? isAr
                      ? 'تسوق أسرع، عروض حصرية، وشحن مجاني على أول طلب من داخل التطبيق.'
                      : 'Faster shopping, exclusive offers & free shipping on your first app order.'
                    : isAr
                    ? 'تجربة تسوق أسرع، متابعة فورية لطلباتك، وعروض حصرية أولاً بأول.'
                    : 'Faster luxury shopping, live order tracking & exclusive drops.'}
                </p>
              </div>
            </div>

            <div className="mt-3.5 flex items-center gap-2">
              <button
                type="button"
                onClick={handleInstallClick}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-white text-neutral-950 hover:bg-neutral-100 active:scale-[0.99] text-xs font-extrabold transition-all cursor-pointer shadow-xs"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{isAr ? 'تحميل التطبيق الآن' : 'Install App Now'}</span>
              </button>
              <button
                type="button"
                onClick={handleDismiss}
                className="py-2.5 px-3 rounded-lg border border-white/15 text-neutral-300 hover:text-white hover:bg-white/5 text-xs font-semibold transition-colors cursor-pointer"
              >
                {isAr ? 'لاحقاً' : 'Later'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. Visual 2-Step Install Guide Modal (iOS Safari / Manual Fallback / Admin App) */}
      {installGuideMode && (
        <div
          className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4 animate-in fade-in duration-200"
          onClick={closeInstallGuide}
        >
          <div
            className="w-full sm:max-w-md rounded-t-2xl sm:rounded-xl bg-white dark:bg-[#141414] border border-neutral-200 dark:border-neutral-800 shadow-2xl overflow-hidden animate-in slide-in-from-bottom-4 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="p-5 bg-[#09090B] text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="relative w-12 h-12 rounded-xl overflow-hidden border border-white/15 shrink-0">
                  <Image
                    src={isAdminGuide ? '/admin-icon-192.png' : '/icon-192.png'}
                    alt={isAdminGuide ? 'GIVORA Admin' : 'GIVORA'}
                    fill
                    className="object-cover"
                  />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold">
                    {isAdminGuide
                      ? isAr
                        ? 'تثبيت تطبيق GIVORA Admin'
                        : 'Install GIVORA Admin App'
                      : isAr
                      ? 'تثبيت تطبيق GIVORA'
                      : 'Install GIVORA App'}
                  </h3>
                  <p className="text-[11px] text-neutral-400 mt-0.5">
                    {isAdminGuide
                      ? isAr
                        ? 'تطبيق إدارة جيفورا'
                        : 'GIVORA Management App'
                      : isAr
                      ? 'خطوات تثبيت سريعة'
                      : 'Quick installation steps'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeInstallGuide}
                className="p-1.5 rounded-full text-neutral-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                aria-label={isAr ? 'إغلاق' : 'Close'}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Steps */}
            <div className="p-5 space-y-4">
              {!isAdminGuide && appFirstOrderPromoEnabled && (
                <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 flex items-center gap-2.5 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                  <Truck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>
                    {isAr
                      ? 'سجّل دخولك من داخل التطبيق للاستفادة من الشحن المجاني على أول طلب.'
                      : 'Sign in inside the app to enjoy free shipping on your 1st order.'}
                  </span>
                </div>
              )}

              {isIOS ? (
                <div className="space-y-3">
                  <div className="flex items-start gap-3 p-3 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
                    <div className="w-8 h-8 rounded-full bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 flex items-center justify-center shrink-0 font-bold text-xs">
                      1
                    </div>
                    <div className="text-xs space-y-1">
                      <p className="font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                        <span>{isAr ? 'اضغط على زر المشاركة' : 'Tap the Share button'}</span>
                        <Share className="h-3.5 w-3.5 text-blue-500 inline" />
                      </p>
                      <p className="text-neutral-500 dark:text-neutral-400">
                        {isAr
                          ? 'في الشريط السفلي لمتصفح Safari.'
                          : 'In the bottom bar of Safari.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 p-3 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
                    <div className="w-8 h-8 rounded-full bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 flex items-center justify-center shrink-0 font-bold text-xs">
                      2
                    </div>
                    <div className="text-xs space-y-1">
                      <p className="font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                        <span>{isAr ? 'اختر «إضافة إلى الشاشة الرئيسية»' : 'Tap "Add to Home Screen"'}</span>
                        <PlusSquare className="h-3.5 w-3.5 text-neutral-700 dark:text-neutral-300 inline" />
                      </p>
                      <p className="text-neutral-500 dark:text-neutral-400">
                        {isAr
                          ? 'ثم اضغط «إضافة» ليظهر تطبيق GIVORA مباشرة على شاشتك.'
                          : 'Then tap "Add" to place GIVORA on your home screen.'}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (isAndroid || isAdminGuide) ? (
                <div className="space-y-3">
                  <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                    {isAdminGuide
                      ? isAr
                        ? 'جاري تحميل تطبيق إدارة GIVORA على جهازك...'
                        : 'Downloading the GIVORA Admin App...'
                      : isAr
                      ? 'جاري تحميل تطبيق GIVORA على جهازك...'
                      : 'Downloading the GIVORA App...'}
                  </div>

                  <div className="flex items-start gap-3 p-3 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
                    <div className="w-8 h-8 rounded-full bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 flex items-center justify-center shrink-0 font-bold text-xs">
                      1
                    </div>
                    <div className="text-xs space-y-1">
                      <p className="font-bold text-neutral-900 dark:text-white">
                        {isAr ? 'افتح الملف بعد اكتمال التحميل' : 'Open the downloaded file'}
                      </p>
                      <p className="text-neutral-500 dark:text-neutral-400">
                        {isAr
                          ? 'اضغط «فتح» من شريط الإشعارات أو من مجلد التنزيلات.'
                          : 'Tap "Open" from notifications or your Downloads folder.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 p-3 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
                    <div className="w-8 h-8 rounded-full bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 flex items-center justify-center shrink-0 font-bold text-xs">
                      2
                    </div>
                    <div className="text-xs space-y-1">
                      <p className="font-bold text-neutral-900 dark:text-white">
                        {isAr ? 'اضغط «تثبيت» وابدأ التسوق' : 'Tap "Install" & start shopping'}
                      </p>
                      <p className="text-neutral-500 dark:text-neutral-400">
                        {isAdminGuide
                          ? isAr
                            ? 'افتح التطبيق وسجّل دخولك لمتابعة الطلبات والتنبيهات.'
                            : 'Open the app and sign in to manage orders and notifications.'
                          : isAr
                          ? 'افتح تطبيق GIVORA للاستمتاع بعروضنا الحصرية ومتابعة طلباتك.'
                          : 'Open GIVORA to explore exclusive offers & track your orders.'}
                      </p>
                    </div>
                  </div>

                  <a
                    href={isAdminGuide ? adminApkDownloadUrl : storeApkDownloadUrl}
                    download={isAdminGuide ? 'GIVORA-Admin.apk' : 'GIVORA.apk'}
                    className="w-full py-2.5 px-4 rounded-lg border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white text-xs font-extrabold flex items-center justify-center gap-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                  >
                    <Download className="h-4 w-4" />
                    <span>
                      {isAdminGuide
                        ? isAr
                          ? 'إعادة تحميل تطبيق الإدارة'
                          : 'Re-download Admin App'
                        : isAr
                        ? 'لم يبدأ التحميل؟ اضغط هنا'
                        : 'Download did not start? Tap here'}
                    </span>
                  </a>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-start gap-3 p-3 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
                    <div className="w-8 h-8 rounded-full bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 flex items-center justify-center shrink-0 font-bold text-xs">
                      1
                    </div>
                    <div className="text-xs space-y-1">
                      <p className="font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                        <span>{isAr ? 'افتح قائمة المتصفح' : 'Open browser menu'}</span>
                        <MoreVertical className="h-3.5 w-3.5 inline" />
                      </p>
                      <p className="text-neutral-500 dark:text-neutral-400">
                        {isAr
                          ? 'اضغط على أيقونة القائمة في أعلى المتصفح.'
                          : 'Tap the menu icon at the top of your browser.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 p-3 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
                    <div className="w-8 h-8 rounded-full bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 flex items-center justify-center shrink-0 font-bold text-xs">
                      2
                    </div>
                    <div className="text-xs space-y-1">
                      <p className="font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                        <span>{isAr ? 'اختر «تثبيت التطبيق»' : 'Select "Install App"'}</span>
                        <Smartphone className="h-3.5 w-3.5 inline" />
                      </p>
                      <p className="text-neutral-500 dark:text-neutral-400">
                        {isAr
                          ? 'سيظهر تطبيق GIVORA مباشرة على شاشتك الرئيسية.'
                          : 'GIVORA will appear right on your home screen.'}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={closeInstallGuide}
                className="w-full py-2.5 px-4 rounded-lg bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 text-xs font-extrabold flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>{isAr ? 'حسناً' : 'Done'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
