'use client';
import { useState, useEffect } from 'react';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { Download, X, Share, PlusSquare, Truck, CheckCircle2, MoreVertical, Smartphone } from 'lucide-react';
import { usePwa } from '@/lib/store/pwa-context';

// Versioned key (v2) so returning visitors who dismissed the old PWA banner immediately see the new Native Android App!
const DISMISS_KEY = 'givora_apk_install_prompt_v2_dismissed_at';
const DISMISS_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export function AppInstallPrompt() {
  const pathname = usePathname();
  const locale = pathname.startsWith('/en') ? 'en' : 'ar';
  const isAr = locale === 'ar';
  const isAdminPath = pathname.includes('/admin');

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

  // Show the sleek floating install offer card 3 seconds after entering storefront (not on /admin)
  useEffect(() => {
    if (isAdminPath || isStandalone || isAppInstalled) {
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

    const timer = setTimeout(() => {
      setShowCard(true);
    }, 1200);

    return () => clearTimeout(timer);
  }, [isAdminPath, isStandalone, isAppInstalled]);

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
      {/* 1. Sleek Luxury Floating Install Card (appears after 3s on storefront) */}
      {showCard && !isAdminPath && !isStandalone && !isAppInstalled && (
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
                      ? 'ثبّت التطبيق وافتحه وسجّل دخولك واحصل على شحن مجاني 0 ج.م لأول طلب!'
                      : 'Install the app, open it & sign in to unlock free shipping on your first order!'
                    : isAr
                    ? 'تجربة تسوق أسرع، تتبع لحظي لطلباتك، وعروض حصرية مباشرة من موبايلك.'
                    : 'Faster luxury shopping, live order tracking, and exclusive drops right on your phone.'}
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
                        ? 'نسخة الإدارة الخاصة — يعمل بشاشة كاملة'
                        : 'Private Admin Dashboard App'
                      : isAr
                      ? 'في خطوتين بس بدون متجر تطبيقات'
                      : '2 quick steps — no app store required'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeInstallGuide}
                className="p-1.5 rounded-full text-neutral-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                aria-label="Close"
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
                      ? 'بعد التثبيت افتح التطبيق من الأيقونة وسجّل دخولك عشان يتفعل الشحن المجاني لأول أوردر!'
                      : 'Open the installed app & sign in to unlock free shipping on your 1st order!'}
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
                          ? 'موجود في الشريط السفلي لمتصفح Safari على الآيفون.'
                          : 'Located at the bottom bar of Safari on your iPhone.'}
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
                          ? 'ثم اضغط «إضافة (Add)» — وهتلاقي التطبيق نزل فوراً على شاشتك.'
                          : 'Then tap "Add" — the app icon will appear immediately on your home screen.'}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (isAndroid || isAdminGuide) ? (
                <div className="space-y-3">
                  <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                    {isAdminGuide
                      ? 'بدأ تحميل ملف تطبيق الإدارة الأصلي للأندرويد (GIVORA-Admin.apk) تلقائياً!'
                      : isAr
                      ? 'بدأ تحميل تطبيق GIVORA الأصلي للأندرويد (GIVORA.apk) تلقائياً!'
                      : 'Downloading the official GIVORA Android App (GIVORA.apk)!'}
                  </div>

                  <div className="flex items-start gap-3 p-3 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
                    <div className="w-8 h-8 rounded-full bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 flex items-center justify-center shrink-0 font-bold text-xs">
                      1
                    </div>
                    <div className="text-xs space-y-1">
                      <p className="font-bold text-neutral-900 dark:text-white">
                        {isAr ? 'اضغط «فتح (Open)» بعد اكتمال التحميل' : 'Tap "Open" once downloaded'}
                      </p>
                      <p className="text-neutral-500 dark:text-neutral-400">
                        {isAr
                          ? 'لو ظهرت رسالة «السماح بالتثبيت من هذا المصدر»، فعّلها مرة واحدة فقط.'
                          : 'If prompted, allow installation from your browser once.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 p-3 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
                    <div className="w-8 h-8 rounded-full bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 flex items-center justify-center shrink-0 font-bold text-xs">
                      2
                    </div>
                    <div className="text-xs space-y-1">
                      <p className="font-bold text-neutral-900 dark:text-white">
                        {isAr ? 'اضغط «تثبيت (Install)» واستمتع بالتطبيق الحقيقي' : 'Tap "Install" & enjoy the native app'}
                      </p>
                      <p className="text-neutral-500 dark:text-neutral-400">
                        {isAdminGuide
                          ? 'هينزل تطبيق مستقل بأيقونة ذهبية وإشعارات فورية للطلبات حتى لو مقفول!'
                          : isAr
                          ? 'إشعارات فورية بصورة المنتج حتى لو التطبيق مقفول + شحن مجاني لأول أوردر!'
                          : 'Instant native push notifications + Free shipping on your 1st order!'}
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
                        ? 'إعادة تحميل GIVORA-Admin.apk'
                        : isAr
                        ? 'لم يبدأ التحميل؟ اضغط لتحميل GIVORA.apk'
                        : 'Download GIVORA.apk again'}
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
                        <span>{isAr ? 'اضغط على قائمة المتصفح' : 'Open browser menu'}</span>
                        <MoreVertical className="h-3.5 w-3.5 inline" />
                      </p>
                      <p className="text-neutral-500 dark:text-neutral-400">
                        {isAr
                          ? 'الثلاث نقاط في أعلى يمين أو يسار متصفح Chrome / Edge.'
                          : 'Tap the three-dot menu icon in Chrome or Edge.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 p-3 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
                    <div className="w-8 h-8 rounded-full bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 flex items-center justify-center shrink-0 font-bold text-xs">
                      2
                    </div>
                    <div className="text-xs space-y-1">
                      <p className="font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                        <span>{isAr ? 'اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية»' : 'Select "Install App" or "Add to Home Screen"'}</span>
                        <Smartphone className="h-3.5 w-3.5 inline" />
                      </p>
                      <p className="text-neutral-500 dark:text-neutral-400">
                        {isAr
                          ? 'وهيتثبت التطبيق على جهازك فوراً ويفتح بشاشة كاملة بدون شريط المتصفح.'
                          : 'The app will install immediately and launch full-screen like a native app.'}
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
                <span>{isAr ? 'فهمت، تمام' : 'Got it'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
