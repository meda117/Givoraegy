'use client';
import { useState, useEffect } from 'react';
import { useLocale } from 'next-intl';
import { BellRing, Check, X, Loader2 } from 'lucide-react';
import { usePwa } from '@/lib/store/pwa-context';
import type { Locale } from '@/types';
import {
  isPushSupported,
  isNativeCapacitorApp,
  getRealNotificationPermission,
  markNativePushGranted,
  subscribeToPush,
  syncExistingPushSubscription,
} from '@/lib/push/client';

const ADMIN_DISMISS_KEY = 'givora_admin_push_banner_dismissed_at';

/**
 * Multi-supervisor device push manager:
 * - Every supervisor device logged into the same admin account gets its own unique push endpoint
 *   saved with role='admin' so ALL supervisors receive new order & new review push notifications simultaneously.
 */
export function AdminPushSync() {
  const locale = (useLocale() === 'en' ? 'en' : 'ar') as Locale;
  const isAr = locale === 'ar';
  const { isStandalone } = usePwa();
  const [showPrompt, setShowPrompt] = useState(false);
  const [isEnabling, setIsEnabling] = useState(false);
  const [justEnabled, setJustEnabled] = useState(false);

  useEffect(() => {
    if (!isPushSupported()) return;
    let cancelled = false;

    const onNativeGranted = () => {
      setShowPrompt(false);
    };
    window.addEventListener('givora:push-granted', onNativeGranted);

    (async () => {
      const perm = await getRealNotificationPermission();
      if (cancelled) return;

      if (perm === 'granted') {
        // Automatically keep this supervisor device registered under role='admin'
        syncExistingPushSubscription({ role: 'admin', isStandalone });
        setShowPrompt(false);
        return;
      }

      // Inside native Android Admin APK, NativeAndroidBridge already asks Android OS directly on launch.
      // Only show the in-app banner on Web/PWA (or if Android permission is truly still 'default' after check).
      if (isNativeCapacitorApp()) {
        setShowPrompt(false);
        return;
      }

      if (perm === 'default') {
        try {
          const dismissedAt = Number(localStorage.getItem(ADMIN_DISMISS_KEY) || '0');
          if (dismissedAt && Date.now() - dismissedAt < 12 * 60 * 60 * 1000) return;
        } catch {}
        setShowPrompt(true);
      }
    })();

    return () => {
      cancelled = true;
      window.removeEventListener('givora:push-granted', onNativeGranted);
    };
  }, [isStandalone]);

  if (!showPrompt && !justEnabled) return null;

  const handleEnable = async () => {
    setIsEnabling(true);
    const res = await subscribeToPush({ role: 'admin', isStandalone });
    setIsEnabling(false);
    if (res.success || res.permission === 'granted') {
      if (isNativeCapacitorApp()) markNativePushGranted();
      setJustEnabled(true);
      setShowPrompt(false);
      setTimeout(() => setJustEnabled(false), 3500);
    } else if (res.permission === 'denied') {
      setShowPrompt(false);
    }
  };

  const handleDismiss = () => {
    setShowPrompt(false);
    try {
      localStorage.setItem(ADMIN_DISMISS_KEY, String(Date.now()));
    } catch {}
  };

  if (justEnabled) {
    return (
      <div className="mb-4 px-4 py-2.5 rounded-md bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
        <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
        <span>
          {isAr
            ? 'تم تفعيل إشعارات الطلبات والتقييمات الجديدة على هذا الجهاز بنجاح!'
            : 'New order & review notifications enabled on this device!'}
        </span>
      </div>
    );
  }

  return (
    <div className="mb-4 px-4 py-3 rounded-lg bg-[#09090B] text-white border border-[#D4AF37]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-8 h-8 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#E8C868] flex items-center justify-center shrink-0">
          <BellRing className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-extrabold text-white">
            {isAr
              ? 'فعّل إشعارات الطلبات والتقييمات الجديدة على هذا الجهاز'
              : 'Enable new order & review alerts on this device'}
          </p>
          <p className="text-[11px] text-neutral-400 mt-0.5">
            {isAr
              ? 'استقبل تنبيهات الطلبات والتقييمات الجديدة فور وصولها.'
              : 'Receive instant push notifications as soon as new orders or reviews arrive.'}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={handleEnable}
          disabled={isEnabling}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-white text-neutral-950 hover:bg-neutral-100 text-xs font-extrabold cursor-pointer disabled:opacity-60"
        >
          {isEnabling ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BellRing className="h-3.5 w-3.5" />}
          <span>{isAr ? 'تفعيل الإشعارات' : 'Enable Notifications'}</span>
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          className="p-1.5 text-neutral-400 hover:text-white rounded-md hover:bg-white/10 cursor-pointer"
          aria-label={isAr ? 'إغلاق' : 'Close'}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
