'use client';

import { useEffect, useState } from 'react';
import { Eye } from 'lucide-react';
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
 * Luxury Live Viewers Counter ("يشاهد هذا المنتج حالياً X شخص")
 * - Respects per-product `showLiveViewers` flag (configurable when adding/editing any product)
 * - Respects global `liveViewersEnabled` master toggle in Admin Settings (real-time synced)
 * - Smoothly fluctuates up and down naturally every few seconds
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

  // Natural fluctuating viewer count
  useEffect(() => {
    if (!isVisible) return;

    const base = 9 + (hashSeed(productId || 'givora') % 14); // 9..22 realistic starting range
    const jitter = Math.floor(Math.random() * 5) - 2; // -2..+2
    const initial = Math.max(7, Math.min(28, base + jitter));
    setViewerCount(initial);

    let timer: ReturnType<typeof setTimeout> | null = null;
    let active = true;

    const scheduleTick = () => {
      const delayMs = 3800 + Math.floor(Math.random() * 3400); // every 3.8s - 7.2s
      timer = setTimeout(() => {
        if (!active) return;
        setViewerCount((prev) => {
          const cur = prev ?? initial;
          // Natural drift: bias gently back toward middle if near edges
          let step: number;
          if (cur <= 8) {
            step = 1 + Math.floor(Math.random() * 3); // +1..+3
          } else if (cur >= 31) {
            step = -(1 + Math.floor(Math.random() * 3)); // -1..-3
          } else {
            const deltas = [-2, -1, -1, 1, 1, 2, 3];
            step = deltas[Math.floor(Math.random() * deltas.length)];
          }
          const next = Math.max(6, Math.min(34, cur + step));
          setTrend(next > cur ? 'up' : next < cur ? 'down' : 'idle');
          return next;
        });
        scheduleTick();
      }, delayMs);
    };

    scheduleTick();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [isVisible, productId]);

  if (!isVisible || viewerCount === null) return null;

  return (
    <div
      className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-sm border border-amber-500/25 dark:border-amber-400/20 bg-amber-50/70 dark:bg-amber-950/20 text-neutral-900 dark:text-neutral-100 shadow-2xs"
      role="status"
      aria-live="polite"
    >
      <span className="relative flex h-2.5 w-2.5 flex-shrink-0">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75" />
        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-600 dark:bg-emerald-400" />
      </span>

      <Eye className="h-4 w-4 text-amber-700 dark:text-amber-400 flex-shrink-0" />

      <span className="text-xs sm:text-[13px] font-bold leading-none">
        {isAr ? (
          <>
            يشاهد هذا المنتج حالياً{' '}
            <span
              className={`inline-block font-mono font-black text-sm px-1.5 py-0.5 rounded-xs mx-0.5 tabular-nums transition-colors duration-300 ${
                trend === 'up'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : trend === 'down'
                  ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                  : 'bg-neutral-900/10 dark:bg-white/10 text-neutral-950 dark:text-white'
              }`}
            >
              {viewerCount}
            </span>{' '}
            شخص
          </>
        ) : (
          <>
            <span
              className={`inline-block font-mono font-black text-sm px-1.5 py-0.5 rounded-xs me-1 tabular-nums transition-colors duration-300 ${
                trend === 'up'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : trend === 'down'
                  ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                  : 'bg-neutral-900/10 dark:bg-white/10 text-neutral-950 dark:text-white'
              }`}
            >
              {viewerCount}
            </span>
            people are viewing this product right now
          </>
        )}
      </span>
    </div>
  );
}
