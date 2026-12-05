'use client';
import { X } from 'lucide-react';
import { GivoraLogo } from '@/components/shared/givora-logo';
import { useCustomerAuth } from '@/lib/store/customer-auth-context';
import { usePwa } from '@/lib/store/pwa-context';
import { GivoraAuthForm } from './auth-form';

export function CustomerAuthModal({ locale = 'ar' }: { locale?: 'ar' | 'en' }) {
  const isAr = locale === 'ar';
  const { isAuthModalOpen, closeAuthModal } = useCustomerAuth();
  const { isStandalone } = usePwa();

  if (!isAuthModalOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/65 backdrop-blur-sm transition-opacity animate-in fade-in duration-200"
        onClick={closeAuthModal}
      />

      {/* Modal Dialog */}
      <div className="relative w-full max-w-md max-h-[92vh] overflow-y-auto bg-white dark:bg-[#141414] border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-2xl z-10 animate-in zoom-in-95 duration-200">
        {/* Close Button */}
        <button
          type="button"
          onClick={closeAuthModal}
          className="absolute top-4 end-4 p-2 text-neutral-400 hover:text-neutral-900 dark:hover:text-white rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer z-10"
          aria-label={isAr ? 'إغلاق' : 'Close'}
        >
          <X className="h-4 w-4" />
        </button>

        <div className="p-6 sm:p-8 text-center">
          <div className="flex justify-center mb-4">
            <GivoraLogo className="h-8" />
          </div>

          <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-neutral-950 dark:text-white mb-1">
            {isAr ? 'أهلاً بك في جيفورا' : 'Welcome to Givora'}
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-6">
            {isAr
              ? 'سجّل دخولك أو أنشئ حسابك لمتابعة طلباتك والاستفادة من العروض الحصرية'
              : 'Sign in or create your account for order tracking & exclusive drops'}
          </p>

          <GivoraAuthForm
            locale={locale}
            fromApp={isStandalone}
            onSuccess={closeAuthModal}
          />
        </div>
      </div>
    </div>
  );
}
