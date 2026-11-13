'use client';
import { useState } from 'react';
import { X, ShieldCheck, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { GivoraLogo } from '@/components/shared/givora-logo';
import { useCustomerAuth } from '@/lib/store/customer-auth-context';

export function CustomerAuthModal({ locale = 'ar' }: { locale?: 'ar' | 'en' }) {
  const isAr = locale === 'ar';
  const { isAuthModalOpen, closeAuthModal, loginWithGoogle } = useCustomerAuth();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isAuthModalOpen) return null;

  const handleGoogleLogin = async () => {
    setIsSubmitting(true);
    setErrorMessage(null);
    const res = await loginWithGoogle();
    if (!res.success && res.error) {
      setErrorMessage(res.error);
    }
    setIsSubmitting(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity animate-in fade-in duration-200"
        onClick={closeAuthModal}
      />

      {/* Modal Dialog */}
      <div className="relative w-full max-w-md bg-white dark:bg-[#161616] border border-neutral-200 dark:border-neutral-800 rounded-sm shadow-2xl overflow-hidden z-10 animate-in zoom-in-95 duration-200">
        {/* Close Button */}
        <button
          onClick={closeAuthModal}
          className="absolute top-4 end-4 p-2 text-neutral-400 hover:text-neutral-900 dark:hover:text-white rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
          aria-label={isAr ? 'إغلاق' : 'Close'}
        >
          <X className="h-4 w-4" />
        </button>

        <div className="p-8 sm:p-10 text-center">
          {/* Brand Logo */}
          <div className="flex justify-center mb-6">
            <GivoraLogo className="h-8" />
          </div>

          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-950 dark:text-white mb-2">
            {isAr ? 'تسجيل الدخول إلى جيفورا' : 'Sign in to Givora'}
          </h2>
          <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 mb-8 max-w-xs mx-auto leading-relaxed">
            {isAr
              ? 'سجل دخولك بنقرة واحدة لتتبع شحناتك في جميع محافظات مصر، حفظ عناوينك، وتجربة تسوق سريعة ومميزة.'
              : 'Sign in with one click to track your orders, save addresses, and enjoy an effortless gifting experience.'}
          </p>

          {errorMessage && (
            <div className="mb-6 p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-sm flex items-center gap-2 text-red-600 dark:text-red-400 text-xs text-start">
              <AlertCircle className="h-4 w-4 flex-shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Google Sign-in Button */}
          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={isSubmitting}
            className="w-full flex items-center justify-center gap-3.5 h-12 px-6 rounded-sm border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-neutral-900 dark:text-white font-bold text-sm shadow-xs hover:shadow-sm transition-all duration-150 disabled:opacity-60 disabled:cursor-not-allowed group cursor-pointer"
          >
            {isSubmitting ? (
              <Loader2 className="h-5 w-5 animate-spin text-neutral-900 dark:text-white" />
            ) : (
              /* Google Multicolor G Icon */
              <svg className="h-5 w-5 flex-shrink-0" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
            )}
            <span>
              {isSubmitting
                ? isAr ? 'جاري الاتصال بـ Google...' : 'Connecting to Google...'
                : isAr ? 'متابعة باستخدام Google' : 'Continue with Google'}
            </span>
          </button>

          {/* Features bullet points */}
          <div className="mt-8 pt-6 border-t border-neutral-100 dark:border-neutral-800 space-y-2.5 text-start">
            <div className="flex items-center gap-2.5 text-xs text-neutral-600 dark:text-neutral-400">
              <CheckCircle2 className="h-4 w-4 text-emerald-500 flex-shrink-0" />
              <span>{isAr ? 'تتبع لحظي لجميع طلباتك وحالات الشحن' : 'Real-time order and shipment tracking'}</span>
            </div>
            <div className="flex items-center gap-2.5 text-xs text-neutral-600 dark:text-neutral-400">
              <CheckCircle2 className="h-4 w-4 text-emerald-500 flex-shrink-0" />
              <span>{isAr ? 'حفظ عناوين التوصيل في مصر لتأكيد فوري' : 'Save delivery destinations for 1-click checkout'}</span>
            </div>
            <div className="flex items-center gap-2.5 text-xs text-neutral-600 dark:text-neutral-400">
              <CheckCircle2 className="h-4 w-4 text-emerald-500 flex-shrink-0" />
              <span>{isAr ? 'حفظ تصاميم الهدايا ونصوص الحفر في حسابك' : 'Store custom gift designs and engraving texts'}</span>
            </div>
          </div>

          {/* Security Note */}
          <div className="mt-6 flex items-center justify-center gap-1.5 text-[11px] text-neutral-400">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{isAr ? 'تسجيل دخول آمن ومشفر عبر Google Identity' : 'Encrypted & secure via Google Identity'}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
