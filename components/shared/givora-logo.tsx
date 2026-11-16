'use client';
import { useState, useEffect } from 'react';
import Image from 'next/image';
import { useTheme } from './theme-provider';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { cn } from '@/lib/utils';

interface GivoraLogoProps {
  className?: string;
  variant?: 'full' | 'icon';
  forceMode?: 'light' | 'dark';
  priority?: boolean;
}

// Global module-level logo cache to prevent redundant concurrent Firestore reads across components
let globalLogoData: { light: string | null; dark: string | null } | null = null;
let globalLogoPromise: Promise<{ light: string | null; dark: string | null }> | null = null;

function fetchBrandLogosOnce() {
  if (globalLogoData) return Promise.resolve(globalLogoData);
  if (globalLogoPromise) return globalLogoPromise;

  globalLogoPromise = getDoc(doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'global'))
    .then((snap) => {
      if (snap.exists()) {
        const data = snap.data();
        const res = {
          light: data.logoLightUrl || null,
          dark: data.logoDarkUrl || null,
        };
        globalLogoData = res;
        try {
          if (res.light) localStorage.setItem('givora_logo_light', res.light);
          else localStorage.removeItem('givora_logo_light');
          if (res.dark) localStorage.setItem('givora_logo_dark', res.dark);
          else localStorage.removeItem('givora_logo_dark');
        } catch (_) {}
        return res;
      }
      return { light: null, dark: null };
    })
    .catch(() => ({ light: null, dark: null }))
    .finally(() => {
      globalLogoPromise = null;
    });

  return globalLogoPromise;
}

export function GivoraLogo({ className, variant = 'full', forceMode, priority = false }: GivoraLogoProps) {
  const { resolvedTheme } = useTheme();
  const [logoLight, setLogoLight] = useState<string | null>(globalLogoData?.light || null);
  const [logoDark, setLogoDark] = useState<string | null>(globalLogoData?.dark || null);
  const [isLoaded, setIsLoaded] = useState(!!globalLogoData);

  useEffect(() => {
    // 1. Instant Cache Hydration (0ms)
    if (globalLogoData) {
      setLogoLight(globalLogoData.light);
      setLogoDark(globalLogoData.dark);
      setIsLoaded(true);
      return;
    }

    try {
      const cachedLight = localStorage.getItem('givora_logo_light');
      const cachedDark = localStorage.getItem('givora_logo_dark');
      if (cachedLight) setLogoLight(cachedLight);
      if (cachedDark) setLogoDark(cachedDark);
      if (cachedLight || cachedDark) setIsLoaded(true);
    } catch (_) {}

    // 2. Fetch once in background across all logo instances
    fetchBrandLogosOnce().then((res) => {
      setLogoLight(res.light);
      setLogoDark(res.dark);
      setIsLoaded(true);
    });

    // 3. Listen for immediate admin logo updates
    const handleLogoUpdate = (e: any) => {
      if (e?.detail) {
        if (e.detail.logoLightUrl !== undefined) setLogoLight(e.detail.logoLightUrl);
        if (e.detail.logoDarkUrl !== undefined) setLogoDark(e.detail.logoDarkUrl);
      }
    };

    window.addEventListener('givora-logo-updated', handleLogoUpdate);
    return () => window.removeEventListener('givora-logo-updated', handleLogoUpdate);
  }, []);

  const activeMode = forceMode || resolvedTheme || 'light';
  const isDarkMode = activeMode === 'dark';

  const activeLogoUrl = isDarkMode
    ? (logoDark || logoLight)
    : (logoLight || logoDark);

  if (activeLogoUrl) {
    return (
      <div className={cn('relative inline-flex items-center justify-center transition-opacity duration-200', className)}>
        <Image
          src={activeLogoUrl}
          alt="Givora"
          width={variant === 'icon' ? 44 : 160}
          height={variant === 'icon' ? 44 : 44}
          priority={priority}
          className={cn(
            'object-contain max-h-10 w-auto transition-transform duration-200 select-none',
            variant === 'icon' ? 'h-9 w-9' : 'h-8 sm:h-9 md:h-10'
          )}
        />
      </div>
    );
  }

  // Fallback to Signature Typography Logo
  if (variant === 'icon') {
    return (
      <div className={cn('inline-flex items-center justify-center', className)}>
        <span
          className="font-black tracking-wider text-xl text-neutral-950 dark:text-white transition-colors duration-150 select-none"
          style={{ fontFamily: "var(--font-sans), sans-serif" }}
        >
          G
        </span>
      </div>
    );
  }

  return (
    <div className={cn('inline-flex items-center', className)}>
      <span
        style={{
          fontFamily: "var(--font-sans), sans-serif",
          letterSpacing: '0.24em',
        }}
        className="font-black text-lg md:text-xl tracking-[0.24em] text-neutral-950 dark:text-white transition-colors duration-150 select-none uppercase"
      >
        GIVORA
      </span>
    </div>
  );
}
