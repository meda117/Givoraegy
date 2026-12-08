'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  ShoppingCart,
  BarChart3,
  Package,
  Bell,
} from 'lucide-react';
import { collection, onSnapshot } from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import { db, adminClientDb, adminAuth } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getSeenOrderIds, isSameLocalDay, SEEN_ORDERS_EVENT } from '@/lib/admin/seen-orders';
import type { Locale } from '@/types';

/**
 * Native-App-Grade Bottom Navigation Bar for GIVORA Admin (Mobile & GIVORA-Admin.apk).
 * Instant 1-tap switching between Overview, Orders (with live badge), Traffic Analytics,
 * Products, and Push Notifications.
 */
export function AdminMobileNav({ locale }: { locale: Locale }) {
  const pathname = usePathname();
  const isAr = locale === 'ar';
  const [unopenedCount, setUnopenedCount] = useState(0);
  const [seenIds, setSeenIds] = useState<Set<string>>(() => getSeenOrderIds());
  const [liveOrders, setLiveOrders] = useState<Array<{ id: string; status?: string; createdAt?: string }>>([]);

  useEffect(() => {
    const syncSeen = () => setSeenIds(getSeenOrderIds());
    syncSeen();
    window.addEventListener(SEEN_ORDERS_EVENT, syncSeen);
    window.addEventListener('storage', syncSeen);
    return () => {
      window.removeEventListener(SEEN_ORDERS_EVENT, syncSeen);
      window.removeEventListener('storage', syncSeen);
    };
  }, []);

  useEffect(() => {
    let unsub: (() => void) | null = null;
    const attach = () => {
      unsub?.();
      const activeDb = adminAuth.currentUser ? adminClientDb : db;
      unsub = onSnapshot(
        collection(activeDb, COLLECTIONS.ORDERS),
        (snap) => {
          const rows: Array<{ id: string; status?: string; createdAt?: string }> = [];
          snap.forEach((d) => {
            const data = d.data();
            rows.push({ id: d.id, status: data?.status, createdAt: data?.createdAt });
          });
          setLiveOrders(rows);
        },
        () => {}
      );
    };
    attach();
    const unsubAuth = onAuthStateChanged(adminAuth, attach);
    return () => {
      unsubAuth();
      unsub?.();
    };
  }, []);

  useEffect(() => {
    const todayUnopened = liveOrders.filter(
      (o) => o.status === 'new' && isSameLocalDay(o.createdAt) && !seenIds.has(o.id)
    ).length;
    const allUnopened = liveOrders.filter((o) => o.status === 'new' && !seenIds.has(o.id)).length;
    setUnopenedCount(todayUnopened > 0 ? todayUnopened : allUnopened);
  }, [liveOrders, seenIds]);

  const tabs = [
    {
      id: 'overview',
      href: `/${locale}/admin`,
      match: (p: string) => p === `/${locale}/admin` || p === `/${locale}/admin/`,
      label: isAr ? 'الرئيسية' : 'Home',
      icon: LayoutDashboard,
    },
    {
      id: 'orders',
      href: `/${locale}/admin/orders?tab=today`,
      match: (p: string) => p.startsWith(`/${locale}/admin/orders`),
      label: isAr ? 'الطلبات' : 'Orders',
      icon: ShoppingCart,
      badge: unopenedCount,
    },
    {
      id: 'analytics',
      href: `/${locale}/admin/analytics`,
      match: (p: string) => p.startsWith(`/${locale}/admin/analytics`),
      label: isAr ? 'الزيارات' : 'Traffic',
      icon: BarChart3,
    },
    {
      id: 'products',
      href: `/${locale}/admin/products`,
      match: (p: string) => p.startsWith(`/${locale}/admin/products`),
      label: isAr ? 'المنتجات' : 'Catalog',
      icon: Package,
    },
    {
      id: 'notifications',
      href: `/${locale}/admin/notifications`,
      match: (p: string) => p.startsWith(`/${locale}/admin/notifications`),
      label: isAr ? 'الإشعارات' : 'Alerts',
      icon: Bell,
    },
  ];

  return (
    <nav
      aria-label={isAr ? 'التنقل السريع للإدارة' : 'Admin Quick Navigation'}
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-[#0D0D10]/95 backdrop-blur-xl border-t border-neutral-200/80 dark:border-white/10 shadow-[0_-10px_30px_rgba(0,0,0,0.12)] print:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <div className="grid grid-cols-5 h-16 items-center px-1.5">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = tab.match(pathname);
          return (
            <Link
              key={tab.id}
              href={tab.href}
              className={`relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl transition-all ${
                active
                  ? 'text-neutral-950 dark:text-white font-extrabold'
                  : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
              }`}
            >
              {active && (
                <span className="absolute top-0.5 w-7 h-1 rounded-full bg-[#D4AF37]" />
              )}
              <div className="relative">
                <Icon
                  className={`h-5 w-5 transition-transform ${
                    active ? 'stroke-[2.3] scale-105 text-neutral-950 dark:text-[#E8C868]' : 'stroke-[1.75]'
                  }`}
                />
                {tab.badge !== undefined && tab.badge > 0 && (
                  <span className="absolute -top-1.5 -end-2.5 min-w-[17px] h-[17px] px-1 rounded-full bg-red-600 text-white text-[9px] font-black flex items-center justify-center leading-none shadow-sm">
                    {tab.badge > 99 ? '99+' : tab.badge}
                  </span>
                )}
              </div>
              <span className="text-[10px] leading-none tracking-tight">{tab.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
