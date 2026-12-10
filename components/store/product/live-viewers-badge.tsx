'use client';

import { useEffect, useRef, useState } from 'react';
import { Eye, Flame, TrendingUp } from 'lucide-react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import type { Locale } from '@/types';

interface LiveViewersBadgeProps {
  productId: string;
  productEnabled?: boolean;
  locale: Locale;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Luxury Live Viewers Card ("يشاهد هذا المنتج حالياً X شخص")
 * - Organic, varied per-product ranges (some 4–15, some 11–28, some 18–41)
 * - Natural human traffic waves (quick bursts + brief pauses, ~1.5s–3.6s rhythm)
 * - Premium editorial Givora styling with live pulsing beacon & animated counter
 */
export function LiveViewersBadge({
  productId,
  productEnabled = true,
  locale,
}: LiveViewersBadgeProps) {
  const isAr = locale === 'ar';
  const [globalEnabled, setGlobalEnabled] = useState<boolean>(true);
  const [viewerCount, setViewerCount] = useState<number | null>(null);
  const [trend, setTrend] = useState<'up' | 'down' | 'idle'>('idle');
  const [justTicked, setJustTicked] = useState(false);

  const momentumRef = useRef<number>(0);

  // Real-time sync with global master toggle in website_settings/global
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'global'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          if (data.liveViewersEnabled !== undefined) {
            setGlobalEnabled(Boolean(data.liveViewersEnabled));
          }
        }
      },
      () => {}
    );
    return () => unsub();
  }, []);

  const isVisible = productEnabled !== false && globalEnabled;

  // Organic per-product range + realistic ad-traffic momentum waves
  useEffect(() => {
    if (!isVisible) return;

    const h = hashSeed(productId || 'givora');
    // 3 distinct organic popularity tiers so every product feels unique and believable
    const tier = h % 3;
    const minBound = tier === 0 ? 4 : tier === 1 ? 9 : 15;
    const maxBound = tier === 0 ? 17 : tier === 1 ? 29 : 43;
    const span = maxBound - minBound;

    // Fresh organic starting count inside this product's natural range
    const startOffset = Math.floor(Math.random() * Math.max(4, Math.floor(span * 0.72)));
    const initial = Math.max(minBound + 1, Math.min(maxBound - 1, minBound + startOffset));
    setViewerCount(initial);
    momentumRef.current = Math.random() > 0.45 ? 1 : -1;

    let timer: ReturnType<typeof setTimeout> | null = null;
    let pulseTimer: ReturnType<typeof setTimeout> | null = null;
    let active = true;

    const scheduleTick = (delayMs: number) => {
      timer = setTimeout(() => {
        if (!active) return;

        setViewerCount((prev) => {
          const cur = prev ?? initial;

          // Flip momentum occasionally or near edges to create real-looking traffic waves
          if (cur <= minBound + 2) {
            momentumRef.current = 1;
          } else if (cur >= maxBound - 2) {
            momentumRef.current = -1;
          } else if (Math.random() < 0.36) {
            momentumRef.current = -momentumRef.current;
          }

          const dir = momentumRef.current;
          // Varied natural magnitudes: mostly ±1..±3, occasional ±4 burst
          const magnitudes = [1, 1, 2, 2, 3, 4];
          const mag = magnitudes[Math.floor(Math.random() * magnitudes.length)];
          const delta = dir * mag;
          const next = Math.max(minBound, Math.min(maxBound, cur + delta));

          setTrend(next > cur ? 'up' : next < cur ? 'down' : 'idle');
          return next;
        });

        setJustTicked(true);
        if (pulseTimer) clearTimeout(pulseTimer);
        pulseTimer = setTimeout(() => {
          if (active) setJustTicked(false);
        }, 420);

        // Natural varied rhythm: fast bursts (1.4s - 2.3s) mixed with brief organic pauses (2.5s - 3.8s)
        const nextDelay =
          Math.random() < 0.65
            ? 1450 + Math.floor(Math.random() * 1050)
            : 2500 + Math.floor(Math.random() * 1300);
        scheduleTick(nextDelay);
      }, delayMs);
    };

    // Quick first natural tick so visitor immediately notices live movement
    scheduleTick(1500 + Math.floor(Math.random() * 900));

    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      if (pulseTimer) clearTimeout(pulseTimer);
    };
  }, [isVisible, productId]);

  if (!isVisible || viewerCount === null) return null;

  const isHighDemand = viewerCount >= 18;
  const subCaptionAr = isHighDemand
    ? 'إقبال مرتفع الآن — يُطلب بكثرة اليوم'
    : viewerCount >= 10
    ? 'اهتمام نشط بهذا المنتج الآن'
    : 'يتصفح العملاء هذا المنتج الآن';
  const subCaptionEn = isHighDemand
    ? 'High demand right now — selling fast'
    : viewerCount >= 10
    ? 'Active interest on this item'
    : 'Shoppers are browsing this item now';

  return (
    <div
      className="group relative overflow-hidden rounded-xl border border-neutral-200/90 dark:border-white/10 bg-gradient-to-l from-white via-[#FAF8F4] to-white dark:from-[#161618] dark:via-[#1B1916] dark:to-[#161618] px-3.5 py-2.5 sm:px-4 sm:py-3 shadow-[0_8px_24px_-14px_rgba(0,0,0,0.16)] dark:shadow-[0_10px_28px_-12px_rgba(0,0,0,0.6)] transition-all"
      role="status"
      aria-live="polite"
    >
      {/* Subtle luxury gold hairline top accent */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#C9A227]/60 to-transparent" />

      <div className="flex items-center justify-between gap-3">
        {/* Start: Beacon icon + live count copy */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 shadow-sm">
            {isHighDemand ? (
              <Flame className="h-4 w-4 text-amber-400 dark:text-amber-600" />
            ) : (
              <Eye className="h-4 w-4" />
            )}
            <span className="absolute -top-0.5 -end-0.5 flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-500 opacity-80" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500 ring-2 ring-white dark:ring-[#161618]" />
            </span>
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-xs sm:text-[13px] font-bold text-neutral-900 dark:text-neutral-100 leading-snug">
              {isAr ? (
                <>
                  <span>يشاهد هذا المنتج حالياً</span>
                  <span
                    className={`inline-flex items-center gap-1 font-mono font-black text-sm px-2 py-0.5 rounded-full tabular-nums transition-all duration-300 ${
                      justTicked ? 'scale-105' : 'scale-100'
                    } ${
                      trend === 'up'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/30'
                        : trend === 'down'
                        ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 ring-1 ring-amber-500/25'
                        : 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950'
                    }`}
                  >
                    <span>{viewerCount}</span>
                    {trend === 'up' && <TrendingUp className="h-3 w-3" />}
                  </span>
                  <span>شخص</span>
                </>
              ) : (
                <>
                  <span
                    className={`inline-flex items-center gap-1 font-mono font-black text-sm px-2 py-0.5 rounded-full tabular-nums transition-all duration-300 ${
                      justTicked ? 'scale-105' : 'scale-100'
                    } ${
                      trend === 'up'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/30'
                        : trend === 'down'
                        ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 ring-1 ring-amber-500/25'
                        : 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950'
                    }`}
                  >
                    <span>{viewerCount}</span>
                    {trend === 'up' && <TrendingUp className="h-3 w-3" />}
                  </span>
                  <span>people viewing right now</span>
                </>
              )}
            </div>

            <p className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 mt-0.5 truncate">
              {isAr ? subCaptionAr : subCaptionEn}
            </p>
          </div>
        </div>

        {/* End: Sleek LIVE pill */}
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-400 text-[10px] font-black tracking-wide flex-shrink-0">
          <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-pulse" />
          <span>{isAr ? 'مباشر' : 'LIVE'}</span>
        </div>
      </div>
    </div>
  );
}
