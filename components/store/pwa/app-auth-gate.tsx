'use client';
import { useState, useEffect } from 'react';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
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
  const locale: 'ar' | 'en' = pathname.startsWith('/en') ? 'en' : 'ar';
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
    <div className="fixed inset-0 z-[85] bg-white dark:bg-[#0D0D0F] overflow-y-auto animate-in fade-in duration-300">
      {/* Luxury Dark Header Hero */}
      <div className="relative bg-[#09090B] text-white pt-10 pb-12 px-6 text-center overflow-hidden">
        <div
          className="absolute inset-0 opacity-20 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 50% 0%, rgba(212,175,55,0.45), transparent 65%)',
          }}
        />
        <div className="relative z-10 max-w-md mx-auto flex flex-col items-center space-y-3">
          <div className="relative w-16 h-16 rounded-2xl overflow-hidden border border-white/15 shadow-lg">
            <Image src="/icon-192.png" alt="GIVORA" fill className="object-cover" priority />
          </div>
          <div>
            <p className="text-lg font-black tracking-[0.28em] uppercase text-white">GIVORA</p>
            <div className="w-8 h-0.5 bg-[#D4AF37] mx-auto mt-1.5 rounded-full" />
          </div>
          <h1 className="text-xl font-extrabold text-white pt-1">
            {isAr ? 'أهلاً بك في تطبيق جيفورا' : 'Welcome to the GIVORA App'}
          </h1>
          {appFirstOrderPromoEnabled && (
            <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/35 text-[#F0D57A] text-xs font-extrabold">
              <Truck className="h-3.5 w-3.5" />
              <span>
                {isAr
                  ? 'سجّل دخولك الآن واحصل على شحن مجاني لأول أوردر!'
                  : 'Sign in now & unlock Free Shipping on your 1st order!'}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Elevated Luxury Auth Card */}
      <div className="max-w-md mx-auto px-4 -mt-6 pb-10">
        <div className="rounded-2xl bg-white dark:bg-[#141414] border border-neutral-200 dark:border-neutral-800 shadow-[0_20px_60px_-15px_rgba(0,0,0,0.2)] p-5 sm:p-6">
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
  );
}
