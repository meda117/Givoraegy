'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { CheckCircle2, ShoppingBag, X } from 'lucide-react';
import {
  getNextUniqueSocialProofCustomer,
  type SocialProofCustomer,
} from '@/lib/marketing/social-proof-names';

export interface SocialProofProductItem {
  id: string;
  nameAr: string;
  nameEn: string;
  slug: string;
  image: string;
}

interface SocialProofToastProps {
  initialEnabled?: boolean;
  products?: SocialProofProductItem[];
}

interface ActiveToast {
  id: string;
  customer: SocialProofCustomer;
  product: SocialProofProductItem;
}

/**
 * Luxury Random Purchase Social-Proof Notification Toast
 * - Picks a real random published product (with its thumbnail & clickable link)
 * - Generates a guaranteed non-repeating Egyptian customer full name + city
 * - Live-synced with `website_settings/global.socialProofEnabled` (instant Admin toggle)
 * - Automatically pauses on /checkout, /cart, /admin, and /auth pages
 */
export function SocialProofToast({
  initialEnabled = true,
  products: initialProducts = [],
}: SocialProofToastProps) {
  const pathname = usePathname() || '';
  const isEn = pathname.startsWith('/en');
  const locale = isEn ? 'en' : 'ar';

  const [isEnabled, setIsEnabled] = useState<boolean>(initialEnabled);
  const [products, setProducts] = useState<SocialProofProductItem[]>(initialProducts);
  const [activeToast, setActiveToast] = useState<ActiveToast | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [sessionMuted, setSessionMuted] = useState(false);

  const dismissCountRef = useRef(0);
  const lastProductIdRef = useRef<string>('');
  const isHoveredRef = useRef(false);

  // Skip distracting pages like checkout, cart, admin, auth
  const isSuppressedRoute =
    pathname.includes('/checkout') ||
    pathname.includes('/cart') ||
    pathname.includes('/admin') ||
    pathname.includes('/auth');

  // Keep enabled state synced with SSR layout prop (zero persistent Firestore WebChannel!)
  useEffect(() => {
    setIsEnabled(initialEnabled);
  }, [initialEnabled]);

  // Lazily fetch lightweight cached product list ONLY after 5s when enabled on non-suppressed routes
  useEffect(() => {
    if (!isEnabled || isSuppressedRoute || products.length > 0) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled) return;
      fetch('/api/store/social-proof')
        .then((res) => (res.ok ? res.json() : null))
        .then((json) => {
          if (!cancelled && Array.isArray(json?.items) && json.items.length > 0) {
            setProducts(json.items);
          }
        })
        .catch(() => {});
    }, 5000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isEnabled, isSuppressedRoute, products.length]);

  // Immediately hide if admin disables or user enters checkout/cart
  useEffect(() => {
    if (!isEnabled || isSuppressedRoute || sessionMuted) {
      setIsVisible(false);
      const t = setTimeout(() => setActiveToast(null), 250);
      return () => clearTimeout(t);
    }
  }, [isEnabled, isSuppressedRoute, sessionMuted]);

  // Scheduled periodic random purchase notifications
  useEffect(() => {
    if (!isEnabled || isSuppressedRoute || sessionMuted) return;
    if (!Array.isArray(products) || products.length === 0) return;

    let showTimer: ReturnType<typeof setTimeout> | null = null;
    let hideTimer: ReturnType<typeof setTimeout> | null = null;
    let clearTimer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const pickRandomProduct = (): SocialProofProductItem => {
      if (products.length === 1) return products[0];
      const pool = products.filter((p) => p.id !== lastProductIdRef.current);
      const list = pool.length > 0 ? pool : products;
      const chosen = list[Math.floor(Math.random() * list.length)];
      lastProductIdRef.current = chosen.id;
      return chosen;
    };

    const scheduleNext = (delayMs: number) => {
      showTimer = setTimeout(() => {
        if (cancelled) return;
        if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
          scheduleNext(8000);
          return;
        }

        const customer = getNextUniqueSocialProofCustomer();
        const product = pickRandomProduct();
        setActiveToast({
          id: `sp_${Date.now()}`,
          customer,
          product,
        });
        // Trigger smooth entrance on next frame
        requestAnimationFrame(() => {
          if (!cancelled) setIsVisible(true);
        });

        const scheduleHide = (visibleMs: number) => {
          hideTimer = setTimeout(() => {
            if (cancelled) return;
            if (isHoveredRef.current) {
              scheduleHide(2500);
              return;
            }
            setIsVisible(false);
            clearTimer = setTimeout(() => {
              if (!cancelled) setActiveToast(null);
            }, 320);
            // Next popup after natural randomized interval (15s - 25s)
            const nextGap = 15000 + Math.floor(Math.random() * 10000);
            scheduleNext(nextGap);
          }, visibleMs);
        };

        scheduleHide(5500);
      }, delayMs);
    };

    // First toast gently after 6.5s - 9.5s
    const initialDelay = 6500 + Math.floor(Math.random() * 3000);
    scheduleNext(initialDelay);

    return () => {
      cancelled = true;
      if (showTimer) clearTimeout(showTimer);
      if (hideTimer) clearTimeout(hideTimer);
      if (clearTimer) clearTimeout(clearTimer);
    };
  }, [isEnabled, isSuppressedRoute, sessionMuted, products]);

  const handleDismiss = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dismissCountRef.current += 1;
    setIsVisible(false);
    setTimeout(() => setActiveToast(null), 250);
    if (dismissCountRef.current >= 2) {
      setSessionMuted(true);
    }
  };

  if (!activeToast || !isEnabled || isSuppressedRoute || sessionMuted) return null;

  const { customer, product } = activeToast;
  const productTitle = isEn ? product.nameEn || product.nameAr : product.nameAr || product.nameEn;
  const productHref = `/${locale}/products/${encodeURIComponent(product.slug)}`;
  const arVerb = customer.gender === 'female' ? 'قامت' : 'قام';

  return (
    <div
      className={`fixed z-40 pointer-events-none top-[4.25rem] inset-x-3 md:top-auto md:inset-x-auto md:bottom-6 md:start-6 transition-all duration-300 ease-out ${
        isVisible
          ? 'opacity-100 translate-y-0 scale-100'
          : 'opacity-0 -translate-y-3 md:translate-y-4 scale-95'
      }`}
      dir={isEn ? 'ltr' : 'rtl'}
    >
      <div
        onMouseEnter={() => {
          isHoveredRef.current = true;
        }}
        onMouseLeave={() => {
          isHoveredRef.current = false;
        }}
        className="pointer-events-auto relative mx-auto md:mx-0 w-full max-w-[345px] rounded-md border border-neutral-200/90 dark:border-neutral-800 bg-white/95 dark:bg-[#161618]/95 backdrop-blur-md shadow-[0_12px_36px_-10px_rgba(0,0,0,0.22)] dark:shadow-[0_14px_40px_-8px_rgba(0,0,0,0.65)] overflow-hidden"
      >
        {/* Subtle luxury top accent line */}
        <div className="h-[2px] w-full bg-gradient-to-r from-amber-500/80 via-emerald-500/80 to-amber-500/80" />

        <button
          type="button"
          onClick={handleDismiss}
          aria-label={isEn ? 'Close notification' : 'إغلاق الإشعار'}
          className="absolute top-2 end-2 p-1 rounded-full text-neutral-400 hover:text-neutral-800 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer z-10"
        >
          <X className="h-3.5 w-3.5" />
        </button>

        <Link
          href={productHref}
          className="flex items-center gap-3 p-2.5 pe-7 hover:bg-neutral-50/70 dark:hover:bg-white/[0.03] transition-colors"
        >
          {/* Real Product Thumbnail */}
          <div className="relative w-14 h-14 rounded-sm overflow-hidden border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-900 flex-shrink-0">
            {product.image ? (
              <Image
                src={product.image}
                alt={productTitle}
                fill
                sizes="56px"
                className="object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-neutral-400">
                <ShoppingBag className="h-5 w-5" />
              </div>
            )}
          </div>

          {/* Purchase Content */}
          <div className="min-w-0 flex-1 space-y-0.5">
            {isEn ? (
              <>
                <p className="text-[11px] text-neutral-600 dark:text-neutral-300 leading-snug truncate">
                  <strong className="font-extrabold text-neutral-950 dark:text-white">
                    {customer.nameEn}
                  </strong>{' '}
                  from{' '}
                  <span className="font-bold text-neutral-800 dark:text-neutral-200">
                    {customer.cityEn}
                  </span>
                </p>
                <p className="text-xs text-neutral-700 dark:text-neutral-200 leading-snug line-clamp-1">
                  purchased{' '}
                  <strong className="font-black text-neutral-950 dark:text-white">
                    {productTitle}
                  </strong>
                </p>
              </>
            ) : (
              <>
                <p className="text-[11px] text-neutral-600 dark:text-neutral-300 leading-snug truncate">
                  <span>{arVerb} </span>
                  <strong className="font-extrabold text-neutral-950 dark:text-white">
                    {customer.nameAr}
                  </strong>
                  <span> — </span>
                  <span className="font-bold text-neutral-800 dark:text-neutral-200">
                    {customer.cityAr}
                  </span>
                </p>
                <p className="text-xs text-neutral-700 dark:text-neutral-200 leading-snug line-clamp-1">
                  <span>بشراء </span>
                  <strong className="font-black text-neutral-950 dark:text-white">
                    {productTitle}
                  </strong>
                </p>
              </>
            )}

            <div className="flex items-center gap-1.5 pt-0.5 text-[10px] font-bold text-neutral-500 dark:text-neutral-400">
              <CheckCircle2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
              <span className="text-emerald-700 dark:text-emerald-400">
                {isEn ? 'Verified Order' : 'طلب مؤكد'}
              </span>
              <span>•</span>
              <span>{isEn ? customer.timeAgoEn : customer.timeAgoAr}</span>
            </div>
          </div>
        </Link>
      </div>
    </div>
  );
}
