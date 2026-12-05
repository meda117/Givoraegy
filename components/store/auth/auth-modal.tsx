'use client';
import Image from 'next/image';
import { X, Download, Truck } from 'lucide-react';
import { GivoraLogo } from '@/components/shared/givora-logo';
import { useCustomerAuth } from '@/lib/store/customer-auth-context';
import { usePwa } from '@/lib/store/pwa-context';
import { GivoraAuthForm } from './auth-form';

export function CustomerAuthModal({ locale = 'ar' }: { locale?: 'ar' | 'en' }) {
  const isAr = locale === 'ar';
  const { isAuthModalOpen, closeAuthModal } = useCustomerAuth();
  const { isStandalone, isAppInstalled, appFirstOrderPromoEnabled, triggerInstall } = usePwa();

  if (!isAuthModalOpen) return null;

  return (
    <div className="fixed inset-0 z-[85] overflow-y-auto overscroll-contain">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/65 backdrop-blur-sm transition-opacity animate-in fade-in duration-200"
        onClick={closeAuthModal}
      />

      {/* Safe-Area Scrollable Wrapper (prevents top clipping on mobile viewports) */}
      <div className="relative min-h-[100dvh] flex items-start sm:items-center justify-center p-3 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] sm:p-4">
        {/* Modal Dialog */}
        <div
          className="relative w-full max-w-md bg-white dark:bg-[#141414] border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-2xl z-10 animate-in zoom-in-95 duration-200"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Close Button */}
          <button
            type="button"
            onClick={closeAuthModal}
            className="absolute top-3.5 end-3.5 p-2 text-neutral-400 hover:text-neutral-900 dark:hover:text-white rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer z-10"
            aria-label={isAr ? 'إغلاق' : 'Close'}
          >
            <X className="h-4 w-4" />
          </button>

          <div className="p-5 pt-6 sm:p-7 text-center">
            <div className="flex justify-center mb-3">
              <GivoraLogo className="h-7 sm:h-8" />
            </div>

            <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-neutral-950 dark:text-white mb-1">
              {isAr ? 'أهلاً بك في جيفورا' : 'Welcome to Givora'}
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-4">
              {isAr
                ? 'سجّل دخولك أو أنشئ حسابك لمتابعة طلباتك والاستفادة من العروض الحصرية'
                : 'Sign in or create your account for order tracking & exclusive drops'}
            </p>

            {/* Luxury App Download Ad Banner inside Website Login Screen */}
            {!isStandalone && !isAppInstalled && (
              <div className="mb-4 p-3 rounded-xl bg-[#09090B] text-white border border-white/10 text-start relative overflow-hidden">
                <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-[#D4AF37] to-transparent opacity-80" />
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="relative w-9 h-9 rounded-lg overflow-hidden border border-white/15 shrink-0">
                      <Image src="/icon-192.png" alt="GIVORA App" fill className="object-cover" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-white leading-snug">
                        {isAr ? 'حمّل تطبيق GIVORA الآن' : 'Get the GIVORA App'}
                      </p>
                      <p className="text-[10px] text-[#E8C868] font-bold flex items-center gap-1 mt-0.5">
                        <Truck className="h-3 w-3 shrink-0" />
                        <span className="truncate">
                          {appFirstOrderPromoEnabled
                            ? isAr
                              ? 'شحن مجاني 0 ج.م لأول أوردر من التطبيق!'
                              : 'Free shipping on your 1st app order!'
                            : isAr
                            ? 'تسوق أسرع وإشعارات حصرية بالعروض'
                            : 'Faster shopping & exclusive drop alerts'}
                        </span>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => triggerInstall('store')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white text-neutral-950 text-[11px] font-extrabold hover:bg-neutral-100 transition-colors shrink-0 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{isAr ? 'تحميل' : 'Install'}</span>
                  </button>
                </div>
              </div>
            )}

            <GivoraAuthForm
              locale={locale}
              fromApp={isStandalone || isAppInstalled}
              onSuccess={closeAuthModal}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
