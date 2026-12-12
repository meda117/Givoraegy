'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { ShieldCheck, SlidersHorizontal, X } from 'lucide-react';
import {
  getStoredConsent,
  saveTrackingConsent,
  syncConsentToVendors,
  type TrackingConsentState,
} from '@/lib/marketing/consent';

interface ConsentBannerProps {
  requireExplicitConsent?: boolean;
}

/**
 * Consent-Aware Tracking Preference Banner & Modal
 * - Displays automatically ONLY when `requireExplicitConsent` is enabled in Admin Pixels
 *   and the shopper hasn't chosen their preferences yet.
 * - Also listens for `window.dispatchEvent(new Event('givora-open-consent'))` so users
 *   can manage cookie/tracking preferences anytime from the footer.
 */
export function ConsentBanner({ requireExplicitConsent = false }: ConsentBannerProps) {
  const pathname = usePathname() || '';
  const isEn = pathname.startsWith('/en');

  const [visible, setVisible] = useState(false);
  const [showCustomize, setShowCustomize] = useState(false);
  const [analytics, setAnalytics] = useState(true);
  const [marketing, setMarketing] = useState(true);

  useEffect(() => {
    if (pathname.includes('/admin') || pathname.includes('/checkout')) return;
    const stored: TrackingConsentState = getStoredConsent(requireExplicitConsent);
    setAnalytics(stored.analytics);
    setMarketing(stored.marketing);
    syncConsentToVendors(stored);

    if (requireExplicitConsent && !stored.decided) {
      setVisible(true);
    }

    const onOpen = () => {
      const latest = getStoredConsent(requireExplicitConsent);
      setAnalytics(latest.analytics);
      setMarketing(latest.marketing);
      setShowCustomize(true);
      setVisible(true);
    };

    window.addEventListener('givora-open-consent', onOpen);
    return () => window.removeEventListener('givora-open-consent', onOpen);
  }, [pathname, requireExplicitConsent]);

  if (!visible) return null;

  const handleAcceptAll = () => {
    saveTrackingConsent({ analytics: true, marketing: true });
    setVisible(false);
    setShowCustomize(false);
  };

  const handleRejectOptional = () => {
    saveTrackingConsent({ analytics: false, marketing: false });
    setVisible(false);
    setShowCustomize(false);
  };

  const handleSaveCustom = () => {
    saveTrackingConsent({ analytics, marketing });
    setVisible(false);
    setShowCustomize(false);
  };

  return (
    <div
      className="fixed z-50 bottom-20 md:bottom-5 inset-x-3 md:inset-x-auto md:start-6 max-w-md rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white/95 dark:bg-[#141416]/95 backdrop-blur-md shadow-2xl p-4 space-y-3"
      role="dialog"
      aria-label={isEn ? 'Cookie & Privacy Preferences' : 'تفضيلات الخصوصية وملفات الارتباط'}
      dir={isEn ? 'ltr' : 'rtl'}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
          <h3 className="text-xs sm:text-sm font-black text-neutral-950 dark:text-white">
            {isEn ? 'Privacy & Cookie Preferences' : 'تفضيلات الخصوصية وملفات الارتباط'}
          </h3>
        </div>
        <button
          type="button"
          onClick={() => setVisible(false)}
          className="p-1 text-neutral-400 hover:text-neutral-900 dark:hover:text-white cursor-pointer"
          aria-label={isEn ? 'Close' : 'إغلاق'}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <p className="text-[11px] text-neutral-600 dark:text-neutral-400 leading-relaxed">
        {isEn
          ? 'We use cookies to keep your bag working, measure store performance, and show relevant offers. You can change your preferences anytime.'
          : 'نستخدم ملفات الارتباط لحفظ سلة مشترياتك، تحسين أداء المتجر، وعرض عروض مناسبة لاهتماماتك. يمكنك تعديل اختياراتك في أي وقت.'}
      </p>

      {showCustomize && (
        <div className="space-y-2 pt-2 border-t border-neutral-200 dark:border-neutral-800 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-neutral-900 dark:text-white">
              {isEn ? 'Essential (Cart & Checkout)' : 'أساسية (السلة وإتمام الطلب)'}
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
              {isEn ? 'Always On' : 'مفعّلة دائماً'}
            </span>
          </div>

          <label className="flex items-center justify-between gap-2 cursor-pointer">
            <span className="font-bold text-neutral-800 dark:text-neutral-200">
              {isEn ? 'Analytics & Performance (GA4)' : 'التحليلات وتحسين الأداء (GA4)'}
            </span>
            <input
              type="checkbox"
              checked={analytics}
              onChange={(e) => setAnalytics(e.target.checked)}
              className="accent-black dark:accent-white h-4 w-4"
            />
          </label>

          <label className="flex items-center justify-between gap-2 cursor-pointer">
            <span className="font-bold text-neutral-800 dark:text-neutral-200">
              {isEn ? 'Marketing & Offers (Meta, TikTok, Google Ads)' : 'الإعلانات والعروض المخصصة (Meta / TikTok / Google)'}
            </span>
            <input
              type="checkbox"
              checked={marketing}
              onChange={(e) => setMarketing(e.target.checked)}
              className="accent-black dark:accent-white h-4 w-4"
            />
          </label>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        {showCustomize ? (
          <button
            type="button"
            onClick={handleSaveCustom}
            className="flex-1 h-9 px-3 rounded-sm bg-neutral-950 text-white dark:bg-white dark:text-black text-xs font-extrabold cursor-pointer"
          >
            {isEn ? 'Save Preferences' : 'حفظ التفضيلات'}
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={handleAcceptAll}
              className="flex-1 h-9 px-3 rounded-sm bg-neutral-950 text-white dark:bg-white dark:text-black text-xs font-extrabold cursor-pointer"
            >
              {isEn ? 'Accept All' : 'قبول الكل'}
            </button>
            <button
              type="button"
              onClick={handleRejectOptional}
              className="h-9 px-3 rounded-sm border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 text-xs font-bold cursor-pointer"
            >
              {isEn ? 'Essential Only' : 'الأساسية فقط'}
            </button>
            <button
              type="button"
              onClick={() => setShowCustomize(true)}
              className="h-9 px-2.5 rounded-sm border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>{isEn ? 'Customize' : 'تخصيص'}</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
