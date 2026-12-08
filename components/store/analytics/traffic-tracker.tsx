'use client';
import { useEffect, useRef } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  detectTrafficSource,
  detectDeviceCategory,
  getCairoDateString,
  type TrafficSourceKey,
} from '@/lib/analytics/sources';

const SESSION_SOURCE_KEY = 'givora_session_source_v1';
const LAST_VISIT_DAY_KEY = 'givora_last_visit_day_v1';
const EVER_VISITED_KEY = 'givora_ever_visited_v1';

/**
 * Lightweight, zero-blocking storefront Traffic & Source Attribution Tracker.
 * Detects TikTok, Facebook, Instagram, Google, WhatsApp, GIVORA App, Direct, and Other.
 * Deduplicates daily & lifetime unique visitors and fires asynchronously via sendBeacon/keepalive.
 */
export function TrafficTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const lastTrackedPathRef = useRef<string>('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!pathname || pathname.includes('/admin') || pathname.includes('/auth/')) return;
    if (/GivoraAdminAndroidApp/i.test(navigator.userAgent || '')) return;

    const searchStr = searchParams?.toString() ? `?${searchParams.toString()}` : window.location.search || '';
    const fullKey = `${pathname}${searchStr}`;
    if (lastTrackedPathRef.current === fullKey) return;
    lastTrackedPathRef.current = fullKey;

    try {
      const ua = navigator.userAgent || '';
      const isApp =
        /GivoraAndroidApp/i.test(ua) ||
        Boolean((window as any).Capacitor?.isNativePlatform?.()) ||
        window.matchMedia?.('(display-mode: standalone)')?.matches === true;

      const params = new URLSearchParams(searchStr);
      const utmSource = params.get('utm_source') || '';
      const utmMedium = params.get('utm_medium') || '';
      const referrer = document.referrer || '';

      const detected = detectTrafficSource({
        utmSource,
        utmMedium,
        referrer,
        search: searchStr,
        userAgent: ua,
        isApp,
      });

      // Lock first non-direct source for this browsing session so multi-page journeys stay attributed!
      let effectiveSource: TrafficSourceKey = detected;
      const savedSessionSource = sessionStorage.getItem(SESSION_SOURCE_KEY) as TrafficSourceKey | null;
      if (detected !== 'direct') {
        sessionStorage.setItem(SESSION_SOURCE_KEY, detected);
        effectiveSource = detected;
      } else if (savedSessionSource) {
        effectiveSource = savedSessionSource;
      } else {
        sessionStorage.setItem(SESSION_SOURCE_KEY, detected);
      }

      const todayCairo = getCairoDateString();
      const prevDay = localStorage.getItem(LAST_VISIT_DAY_KEY);
      const isUniqueToday = prevDay !== todayCairo;
      const isUniqueAllTime = localStorage.getItem(EVER_VISITED_KEY) !== '1';

      if (isUniqueToday) localStorage.setItem(LAST_VISIT_DAY_KEY, todayCairo);
      if (isUniqueAllTime) localStorage.setItem(EVER_VISITED_KEY, '1');

      // Extract product slug if on a product page
      let productSlug = '';
      const prodMatch = pathname.match(/\/products\/([^/?#]+)/);
      if (prodMatch?.[1]) {
        try {
          productSlug = decodeURIComponent(prodMatch[1]);
        } catch {
          productSlug = prodMatch[1];
        }
      }

      const payload = JSON.stringify({
        path: pathname,
        source: effectiveSource,
        device: detectDeviceCategory(ua, isApp),
        isApp,
        isUniqueToday,
        isUniqueAllTime,
        productSlug,
      });

      // Send asynchronously without ever blocking UI/navigation
      if (typeof navigator.sendBeacon === 'function') {
        const blob = new Blob([payload], { type: 'application/json' });
        navigator.sendBeacon('/api/analytics/track', blob);
      } else {
        fetch('/api/analytics/track', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
          keepalive: true,
        }).catch(() => {});
      }
    } catch {}
  }, [pathname, searchParams]);

  return null;
}
