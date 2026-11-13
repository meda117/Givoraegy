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

export function GivoraLogo({ className, variant = 'full', forceMode, priority = false }: GivoraLogoProps) {
  const { resolvedTheme } = useTheme();
  const [logoLight, setLogoLight] = useState<string | null>(null);
  const [logoDark, setLogoDark] = useState<string | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    // 1. Instant Cache Hydration (0ms)
    try {
      const cachedLight = localStorage.getItem('givora_logo_light');
      const cachedDark = localStorage.getItem('givora_logo_dark');
      if (cachedLight) setLogoLight(cachedLight);
      if (cachedDark) setLogoDark(cachedDark);
      if (cachedLight || cachedDark) setIsLoaded(true);
    } catch (_) {}

    // 2. Fetch fresh from Firestore in background
    const loadBrandLogos = async () => {
      try {
        const snap = await getDoc(doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'global'));
        if (snap.exists()) {
          const data = snap.data();
          const lightUrl = data.logoLightUrl || null;
          const darkUrl = data.logoDarkUrl || null;

          setLogoLight(lightUrl);
          setLogoDark(darkUrl);
          setIsLoaded(true);

          if (lightUrl) localStorage.setItem('givora_logo_light', lightUrl);
          else localStorage.removeItem('givora_logo_light');

          if (darkUrl) localStorage.setItem('givora_logo_dark', darkUrl);
          else localStorage.removeItem('givora_logo_dark');
        }
      } catch (err) {
        // Fallback to typography
        setIsLoaded(true);
      }
    };

    loadBrandLogos();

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
