'use client';
import { useState, useEffect } from 'react';
import { Bell, X, CheckCircle2, Loader2, AlertCircle } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useLocale } from 'next-intl';
import { useCustomerAuth } from '@/lib/store/customer-auth-context';
import { usePwa } from '@/lib/store/pwa-context';
import {
  isPushSupported,
  isNativeCapacitorApp,
  getNotificationPermission,
  getRealNotificationPermission,
  subscribeToPush,
  syncExistingPushSubscription,
} from '@/lib/push/client';

const DISMISS_KEY = 'givora_push_optin_dismissed_v2';
const ENABLED_KEY = 'givora_push_optin_enabled_v2';
const DISMISS_TTL_MS = 24 * 60 * 60 * 1000;

export function PushOptInBanner() {
  const pathname = usePathname();
  const nextIntlLocale = useLocale();
  const isAr = nextIntlLocale !== 'en' && !pathname.startsWith('/en');
  const { customer } = useCustomerAuth();
  const { isStandalone, isAppInstalled } = usePwa();

  const [visible, setVisible] = useState(false);
  const [enabling, setEnabling] = useState(false);
  const [enabledSuccess, setEnabledSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Silently sync existing granted push subscription with signed-in customer info (on mount & app resume)
  useEffect(() => {
    if (!isPushSupported()) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const syncPayload = {
      role: 'customer' as const,
      customerId: customer?.uid || '',
      email: customer?.email || '',
      phone: customer?.phone || '',
      isStandalone: isStandalone || isAppInstalled,
    };

    const onNativeGranted = () => {
      setVisible(false);
    };
    window.addEventListener('givora:push-granted', onNativeGranted);

    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        getRealNotificationPermission().then((p) => {
          if (p === 'granted') {
            setVisible(false);
            syncExistingPushSubscription(syncPayload);
          }
        });
      }
    };
    document.addEventListener('visibilitychange', handleResume);

    (async () => {
      // Inside native Android APK, NativeAndroidBridge already requests OS permission
      // and registers FCM automatically — never pop a duplicate web opt-in banner there!
      const realPerm = await getRealNotificationPermission();
      if (cancelled) return;

      if (realPerm === 'granted') {
        syncExistingPushSubscription(syncPayload);
        setVisible(false);
        return;
      }

      if (isNativeCapacitorApp()) {
        setVisible(false);
        return;
      }

      if (realPerm !== 'default') {
        setVisible(false);
        return;
      }
      if (!isStandalone && !customer?.uid) return;

      try {
        if (localStorage.getItem(ENABLED_KEY) === '1' && getNotificationPermission() === 'granted') {
          return;
        }
        const dismissedAt = Number(localStorage.getItem(DISMISS_KEY) || '0');
        if (dismissedAt && Date.now() - dismissedAt < DISMISS_TTL_MS) return;
      } catch {}

      timer = setTimeout(async () => {
        if (cancelled) return;
        const latestPerm = await getRealNotificationPermission();
        if (!cancelled && latestPerm === 'default') {
          setVisible(true);
        }
      }, 3500);
    })();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      window.removeEventListener('givora:push-granted', onNativeGranted);
      document.removeEventListener('visibilitychange', handleResume);
    };
  }, [customer?.uid, customer?.email, customer?.phone, isStandalone, isAppInstalled]);

  if (!visible || pathname.includes('/admin') || pathname.includes('/checkout')) return null;

  const handleDismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {}
  };

  const handleEnable = async () => {
    setEnabling(true);
    setErrorMsg(null);

    const res = await subscribeToPush({
      role: 'customer',
      customerId: customer?.uid || '',
      email: customer?.email || '',
      phone: customer?.phone || '',
      isStandalone: isStandalone || isAppInstalled,
    });
    setEnabling(false);

    // Strictly show green success ONLY when server actually confirmed saving the device!
    if (res.success) {
      setEnabledSuccess(true);
      try {
        localStorage.setItem(ENABLED_KEY, '1');
        localStorage.setItem(DISMISS_KEY, String(Date.now()));
      } catch {}
      setTimeout(() => setVisible(false), 1600);
    } else if (res.permission === 'denied') {
      try {
        localStorage.setItem(DISMISS_KEY, String(Date.now()));
      } catch {}
      setVisible(false);
    } else {
      setErrorMsg(
        res.error || (isAr ? 'تعذر تفعيل الإشعارات حالياً، يرجى المحاولة لاحقاً' : 'Could not enable notifications')
      );
    }
  };

  return (
    <div
      className="fixed start-3 end-3 sm:start-auto sm:end-6 sm:w-[375px] z-[70] print:hidden animate-in fade-in slide-in-from-top-3 duration-300"
      style={{ top: 'calc(env(safe-area-inset-top, 0px) + 112px)' }}
    >
      <div className="rounded-xl bg-white/98 dark:bg-[#141414]/98 backdrop-blur-xl border border-neutral-200 dark:border-neutral-800 shadow-[0_18px_45px_-12px_rgba(0,0,0,0.35)] p-3.5 flex items-start gap-3">
        <div className="w-9 h-9 rounded-full bg-neutral-950 text-[#D4AF37] dark:bg-white dark:text-neutral-950 flex items-center justify-center shrink-0">
          {enabledSuccess ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          ) : (
            <Bell className="h-4 w-4" />
          )}
        </div>

        <div className="flex-1 min-w-0">
          {enabledSuccess ? (
            <p className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400 pt-1">
              {isAr ? 'تم تفعيل إشعارات جيفورا بنجاح!' : 'Givora notifications enabled!'}
            </p>
          ) : (
            <>
              <p className="text-xs font-extrabold text-neutral-950 dark:text-white">
                {isAr ? 'فعّل إشعارات جيفورا الحصرية' : 'Enable Givora Notifications'}
              </p>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 leading-snug">
                {isAr
                  ? 'خليك أول واحد يعرف بالمنتجات الجديدة والعروض والخصومات وتحديثات طلبك.'
                  : 'Be the first to know about new drops, exclusive discounts & order updates.'}
              </p>
              {errorMsg && (
                <p className="text-[11px] font-bold text-red-600 dark:text-red-400 mt-1.5 flex items-center gap-1">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>{errorMsg}</span>
                </p>
              )}
              <div className="flex items-center gap-2 mt-2.5">
                <button
                  type="button"
                  onClick={handleEnable}
                  disabled={enabling}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 text-[11px] font-extrabold hover:opacity-90 cursor-pointer disabled:opacity-60"
                >
                  {enabling ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Bell className="h-3 w-3" />
                  )}
                  <span>{isAr ? 'تفعيل الإشعارات' : 'Enable Now'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="text-[11px] font-semibold text-neutral-500 hover:text-neutral-900 dark:hover:text-white px-2 py-1 cursor-pointer"
                >
                  {isAr ? 'لاحقاً' : 'Later'}
                </button>
              </div>
            </>
          )}
        </div>

        {!enabledSuccess && (
          <button
            type="button"
            onClick={handleDismiss}
            className="text-neutral-400 hover:text-neutral-900 dark:hover:text-white p-1 cursor-pointer"
            aria-label={isAr ? 'إغلاق' : 'Close'}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
