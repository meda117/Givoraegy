'use client';
import { useState, useEffect } from 'react';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { useLocale } from 'next-intl';
import { Truck, ArrowLeft } from 'lucide-react';
import { useCustomerAuth } from '@/lib/store/customer-auth-context';
import { usePwa } from '@/lib/store/pwa-context';
import { GivoraAuthForm } from '@/components/store/auth/auth-form';

const GUEST_SKIP_KEY = 'givora_app_guest_skipped';

/**
 * Full-screen luxury welcome & login screen displayed when launching
 * the installed GIVORA App (standalone mode) while signed out.
 */
export function AppAuthGate() {
  const pathname = usePathname();
  const nextIntlLocale = useLocale();
  const locale: 'ar' | 'en' = nextIntlLocale === 'en' || pathname.startsWith('/en') ? 'en' : 'ar';
  const isAr = locale === 'ar';

  const { customer, isLoading } = useCustomerAuth();
  const { isStandalone, appFirstOrderPromoEnabled } = usePwa();
  const [skippedForSession, setSkippedForSession] = useState(true);

  useEffect(() => {
    try {
      const skipped = sessionStorage.getItem(GUEST_SKIP_KEY) === '1';
      setSkippedForSession(skipped);
    } catch {
      setSkippedForSession(false);
    }
  }, []);

  // Only show in installed standalone store app when user is not signed in
  if (!isStandalone || isLoading || customer || skippedForSession || pathname.includes('/admin')) {
    return null;
  }

  const handleBrowseAsGuest = () => {
    setSkippedForSession(true);
    try {
      sessionStorage.setItem(GUEST_SKIP_KEY, '1');
    } catch {}
  };

  return (
    <div className="fixed inset-0 z-[90] bg-white dark:bg-[#0D0D0F] overflow-y-auto overscroll-contain animate-in fade-in duration-300">
      <div className="min-h-[100dvh] flex flex-col">
        {/* Luxury Dark Header Hero with Safe-Area Top Padding */}
        <div
          className="relative bg-[#09090B] text-white pb-6 px-5 text-center overflow-hidden shrink-0"
          style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 1.5rem)' }}
        >
          <div
            className="absolute inset-0 opacity-20 pointer-events-none"
            style={{
              background:
                'radial-gradient(circle at 50% 0%, rgba(212,175,55,0.45), transparent 65%)',
            }}
          />
          <div className="relative z-10 max-w-md mx-auto flex flex-col items-center space-y-2.5">
            <div className="relative w-14 h-14 rounded-2xl overflow-hidden border border-white/15 shadow-lg">
              <Image src="/icon-192.png" alt="GIVORA" fill className="object-cover" priority />
            </div>
            <div>
              <p className="text-base font-black tracking-[0.28em] uppercase text-white">GIVORA</p>
              <div className="w-8 h-0.5 bg-[#D4AF37] mx-auto mt-1 rounded-full" />
            </div>
            <h1 className="text-lg font-extrabold text-white">
              {isAr ? 'أهلاً بك في تطبيق جيفورا' : 'Welcome to the GIVORA App'}
            </h1>
            {appFirstOrderPromoEnabled && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/35 text-[#F0D57A] text-[11px] font-extrabold">
                <Truck className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {isAr
                    ? 'سجّل دخولك الآن واحصل على شحن مجاني لأول أوردر!'
                    : 'Sign in now & unlock Free Shipping on your 1st order!'}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Clean Unclipped Luxury Auth Card (Zero negative-margin overlap) */}
        <div
          className="w-full max-w-md mx-auto px-4 pt-4 flex-1"
          style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 2.5rem)' }}
        >
          <div className="rounded-2xl bg-white dark:bg-[#141414] border border-neutral-200 dark:border-neutral-800 shadow-[0_14px_40px_-15px_rgba(0,0,0,0.16)] p-4 sm:p-6">
            <GivoraAuthForm
              locale={locale}
              defaultTab="login"
              fromApp={true}
              onSuccess={() => setSkippedForSession(true)}
            />

            <div className="mt-5 pt-4 border-t border-neutral-100 dark:border-neutral-800 text-center">
              <button
                type="button"
                onClick={handleBrowseAsGuest}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-500 hover:text-neutral-950 dark:hover:text-white transition-colors cursor-pointer"
              >
                <span>{isAr ? 'متابعة التصفح كزائر مؤقتاً' : 'Continue browsing as guest'}</span>
                <ArrowLeft className="h-3.5 w-3.5 ltr:rotate-180" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
