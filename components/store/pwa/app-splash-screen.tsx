'use client';
import { useState, useEffect } from 'react';
import Image from 'next/image';
import { useLocale } from 'next-intl';
import { usePwa } from '@/lib/store/pwa-context';

export function AppSplashScreen() {
  const isAr = useLocale() !== 'en';
  const { isStandalone, isNativeAndroidApp } = usePwa();
  const [visible, setVisible] = useState(false);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    // Native Android APK already renders its own hardware splash screen — skip duplicate web splash for instant launch!
    if (!isStandalone || isNativeAndroidApp) return;
    try {
      if (sessionStorage.getItem('givora_app_splash_shown') === '1') return;
      sessionStorage.setItem('givora_app_splash_shown', '1');
    } catch {}

    setVisible(true);
    const fadeTimer = setTimeout(() => setFading(true), 450);
    const hideTimer = setTimeout(() => setVisible(false), 750);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(hideTimer);
    };
  }, [isStandalone, isNativeAndroidApp]);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-[100] bg-[#09090B] flex flex-col items-center justify-center transition-opacity duration-350 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="flex flex-col items-center gap-4 animate-in fade-in zoom-in-95 duration-300">
        <div className="relative w-20 h-20 rounded-2xl overflow-hidden shadow-[0_0_50px_rgba(212,175,55,0.2)] border border-white/10">
          <Image src="/icon-192.png" alt="GIVORA" fill className="object-cover" priority />
        </div>
        <div className="text-center space-y-2">
          <p className="text-xl font-black tracking-[0.32em] text-white uppercase">GIVORA</p>
          <div className="w-10 h-0.5 bg-[#D4AF37] mx-auto rounded-full" />
          <p className="text-[11px] font-semibold text-neutral-400 pt-1">
            {isAr ? 'جاري فتح المتجر...' : 'Opening Store...'}
          </p>
        </div>
      </div>
    </div>
  );
}
