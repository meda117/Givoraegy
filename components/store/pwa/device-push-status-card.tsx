'use client';
import { useState, useEffect } from 'react';
import { useLocale } from 'next-intl';
import { Bell, CheckCircle2, AlertCircle, Loader2, RefreshCw, Smartphone } from 'lucide-react';
import { useCustomerAuth } from '@/lib/store/customer-auth-context';
import { usePwa } from '@/lib/store/pwa-context';
import {
  isPushSupported,
  getRealNotificationPermission,
  subscribeToPush,
  syncExistingPushSubscription,
} from '@/lib/push/client';

export function DevicePushStatusCard({ locale }: { locale?: 'ar' | 'en' }) {
  const activeLocale = useLocale();
  const resolvedLocale: 'ar' | 'en' = locale ?? (activeLocale === 'en' ? 'en' : 'ar');
  const isAr = resolvedLocale === 'ar';
  const { customer } = useCustomerAuth();
  const { isStandalone, isAppInstalled, isIOS, triggerInstall } = usePwa();

  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('default');
  const [isSubscribedOnServer, setIsSubscribedOnServer] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const checkAndSync = async () => {
      const perm = await getRealNotificationPermission();
      if (cancelled) return;
      setPermission(perm);
      if (perm === 'granted') {
        setIsSubscribedOnServer(true);
        syncExistingPushSubscription({
          role: 'customer',
          customerId: customer?.uid || '',
          email: customer?.email || '',
          phone: customer?.phone || '',
          isStandalone: isStandalone || isAppInstalled,
        }).then(() => {
          if (!cancelled) setIsSubscribedOnServer(true);
        });
      }
    };
    checkAndSync();
    window.addEventListener('givora:push-granted', checkAndSync);
    return () => {
      cancelled = true;
      window.removeEventListener('givora:push-granted', checkAndSync);
    };
  }, [customer?.uid, customer?.email, customer?.phone, isStandalone, isAppInstalled]);

  const handleEnableOrSync = async () => {
    setIsLoading(true);
    setFeedback(null);
    const res = await subscribeToPush({
      role: 'customer',
      customerId: customer?.uid || '',
      email: customer?.email || '',
      phone: customer?.phone || '',
      isStandalone: isStandalone || isAppInstalled,
    });
    setIsLoading(false);
    setPermission(res.permission);

    if (res.success) {
      setIsSubscribedOnServer(true);
      setFeedback({
        type: 'success',
        text: isAr
          ? 'تم تفعيل الإشعارات بنجاح. ستصلك أحدث العروض وتحديثات طلباتك أولاً بأول.'
          : 'Notifications are now active on your device.',
      });
    } else if (res.permission === 'denied') {
      setFeedback({
        type: 'error',
        text: isAr
          ? 'الإشعارات غير مفعّلة في إعدادات الجهاز. يمكنك تفعيلها من إعدادات التطبيق أو المتصفح.'
          : 'Notifications are currently disabled in your device settings.',
      });
    } else {
      setFeedback({
        type: 'error',
        text:
          res.error ||
          (isAr ? 'تعذر تفعيل الإشعارات حالياً، يرجى المحاولة مجدداً.' : 'Could not enable notifications.'),
      });
    }
  };

  // Special helpful guidance for iPhone users inside Safari (not opened from Home Screen yet)
  if (permission === 'unsupported' && isIOS && !isStandalone) {
    return (
      <div className="mb-6 p-4 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <Smartphone className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs">
            <p className="font-extrabold text-amber-950 dark:text-amber-200">
              {isAr ? 'لتفعيل إشعارات GIVORA على الآيفون' : 'Enable GIVORA Push on iPhone'}
            </p>
            <p className="text-amber-800 dark:text-amber-300 mt-0.5 leading-relaxed">
              {isAr
                ? 'أضف تطبيق GIVORA إلى الشاشة الرئيسية ثم افتحه لتصلك تنبيهات العروض وطلباتك.'
                : 'Add GIVORA to your Home Screen and open it to receive offers & order updates.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => triggerInstall('store')}
          className="px-3.5 py-2 rounded-md bg-neutral-950 text-white text-xs font-extrabold shrink-0 cursor-pointer"
        >
          {isAr ? 'طريقة التثبيت' : 'How to Install'}
        </button>
      </div>
    );
  }

  if (!isPushSupported()) return null;

  const isActive = permission === 'granted' && isSubscribedOnServer;

  return (
    <div className="mb-6 p-4 rounded-lg bg-white dark:bg-[#1A1A1A] border border-neutral-200 dark:border-neutral-800 shadow-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
              isActive
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                : 'bg-neutral-950 text-[#D4AF37] dark:bg-white dark:text-neutral-950'
            }`}
          >
            {isActive ? <CheckCircle2 className="h-5 w-5" /> : <Bell className="h-5 w-5" />}
          </div>
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-extrabold text-neutral-950 dark:text-white">
              {isActive
                ? isAr
                  ? 'إشعارات جيفورا مفعّلة'
                  : 'Givora Notifications Active'
                : isAr
                ? 'فعّل إشعارات جيفورا'
                : 'Enable Givora Notifications'}
            </p>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 leading-relaxed">
              {isActive
                ? isAr
                  ? 'تصلك تنبيهات المنتجات الجديدة والعروض الحصرية وتحديثات طلباتك أولاً بأول.'
                  : 'You receive instant alerts for new drops, exclusive offers & order updates.'
                : isAr
                ? 'كن أول من يعرف بالعروض الحصرية والمنتجات الجديدة وتحديثات طلبك.'
                : 'Be the first to know about new drops, exclusive offers & order updates.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleEnableOrSync}
          disabled={isLoading}
          className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md text-xs font-extrabold transition-all shrink-0 cursor-pointer disabled:opacity-60 ${
            isActive
              ? 'bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-neutral-700'
              : 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 hover:opacity-90'
          }`}
        >
          {isLoading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : isActive ? (
            <RefreshCw className="h-3.5 w-3.5" />
          ) : (
            <Bell className="h-3.5 w-3.5" />
          )}
          <span>
            {isActive
              ? isAr
                ? 'تحديث'
                : 'Refresh'
              : isAr
              ? 'تفعيل الإشعارات'
              : 'Enable Notifications'}
          </span>
        </button>
      </div>

      {feedback && (
        <div
          className={`mt-3 p-2.5 rounded-md text-xs font-bold flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
              : 'bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}
    </div>
  );
}
