'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

/**
 * Ultra-lightweight top gold progress bar for instant 0ms visual feedback
 * whenever the user taps any internal link across Website, Store APK, and Admin APK.
 */
export function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);
  const trickleRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const hideRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const safetyRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = () => {
    if (trickleRef.current) clearInterval(trickleRef.current);
    if (hideRef.current) clearTimeout(hideRef.current);
    if (safetyRef.current) clearTimeout(safetyRef.current);
    trickleRef.current = null;
    hideRef.current = null;
    safetyRef.current = null;
  };

  // Finish bar smoothly as soon as route changes
  useEffect(() => {
    clearTimers();
    if (visible) {
      setProgress(100);
      hideRef.current = setTimeout(() => {
        setVisible(false);
        setProgress(0);
      }, 180);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, searchParams]);

  // Listen globally for clicks on internal links so feedback starts at 0ms
  useEffect(() => {
    const startBar = () => {
      clearTimers();
      setVisible(true);
      setProgress(24);
      trickleRef.current = setInterval(() => {
        setProgress((prev) => (prev >= 88 ? prev : prev + Math.max(2, (90 - prev) * 0.18)));
      }, 140);
      // Safety auto-hide if route navigation was prevented or same-route
      safetyRef.current = setTimeout(() => {
        clearTimers();
        setVisible(false);
        setProgress(0);
      }, 8000);
    };

    const handleClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target && anchor.target !== '_self') return;
      if (anchor.hasAttribute('download')) return;

      const rawHref = anchor.getAttribute('href') || '';
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:')) {
        return;
      }

      try {
        const dest = new URL(anchor.href, window.location.href);
        if (dest.origin !== window.location.origin) return;
        const curr = window.location.pathname + window.location.search;
        const next = dest.pathname + dest.search;
        if (curr === next) return;
        startBar();
      } catch {}
    };

    document.addEventListener('click', handleClick, true);
    return () => {
      document.removeEventListener('click', handleClick, true);
      clearTimers();
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className="fixed top-0 inset-x-0 z-[9999] h-[3px] pointer-events-none bg-transparent print:hidden"
    >
      <div
        className="h-full bg-gradient-to-r from-[#C89F2B] via-[#E8C868] to-[#D4AF37] shadow-[0_0_8px_rgba(212,175,55,0.65)] transition-[width] duration-150 ease-out"
        style={{ width: `${progress}%` }}
      />
    </div>
  );
}
