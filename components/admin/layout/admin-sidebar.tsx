'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Package,
  PlusCircle,
  Tags,
  ShoppingCart,
  ShoppingBag,
  Users,
  Ticket,
  Home,
  Truck,
  Star,
  Settings,
  ChevronDown,
  ChevronRight,
  FileText,
  Shield,
  X,
  CreditCard,
  Bell,
  Radio,
  BarChart3,
  Wallet,
} from 'lucide-react';
import { collection, onSnapshot } from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import { db, adminClientDb, adminAuth } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getAdminAuthHeaders } from '@/lib/firebase/admin-client-headers';
import { getSeenOrderIds, isSameLocalDay, SEEN_ORDERS_EVENT } from '@/lib/admin/seen-orders';
import { GivoraLogo } from '@/components/shared/givora-logo';
import { cn } from '@/lib/utils';
import type { Locale } from '@/types';

interface NavGroup {
  title: { ar: string; en: string };
  items: {
    id: string;
    icon: any;
    label: { ar: string; en: string };
    href: string;
    children?: { label: { ar: string; en: string }; href: string }[];
  }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: { ar: 'الرئيسية والمبيعات', en: 'Dashboard & Sales' },
    items: [
      {
        id: 'overview',
        icon: LayoutDashboard,
        label: { ar: 'نظرة عامة', en: 'Overview' },
        href: '/admin',
      },
      {
        id: 'analytics',
        icon: BarChart3,
        label: { ar: 'الأرباح والزيارات', en: 'Profits & Traffic' },
        href: '/admin/analytics',
      },
      {
        id: 'finance',
        icon: Wallet,
        label: { ar: 'الجرد الذكي والمالية', en: 'Smart Finance & Audit' },
        href: '/admin/finance',
      },
      {
        id: 'orders',
        icon: ShoppingCart,
        label: { ar: 'الطلبات والمبيعات', en: 'Orders' },
        href: '/admin/orders',
        children: [
          { label: { ar: 'طلبات اليوم', en: "Today's Orders" }, href: '/admin/orders?tab=today' },
          { label: { ar: 'كل الطلبات', en: 'All Orders' }, href: '/admin/orders' },
          { label: { ar: 'سجل الطلبات', en: 'Orders History' }, href: '/admin/orders?tab=history' },
        ],
      },
      {
        id: 'abandoned-carts',
        icon: ShoppingBag,
        label: { ar: 'السلات غير المكتملة', en: 'Abandoned Carts' },
        href: '/admin/abandoned-carts',
      },
      {
        id: 'customers',
        icon: Users,
        label: { ar: 'قاعدة العملاء', en: 'Customers' },
        href: '/admin/customers',
        children: [
          { label: { ar: 'كل العملاء', en: 'All Customers' }, href: '/admin/customers' },
          { label: { ar: 'عملاء التطبيق', en: 'App Customers' }, href: '/admin/customers?segment=app' },
          { label: { ar: 'عملاء الموقع', en: 'Website Customers' }, href: '/admin/customers?segment=web' },
        ],
      },
    ],
  },
  {
    title: { ar: 'المنتجات والأقسام', en: 'Catalog' },
    items: [
      {
        id: 'products',
        icon: Package,
        label: { ar: 'المنتجات', en: 'Products' },
        href: '/admin/products',
      },
      {
        id: 'add-product',
        icon: PlusCircle,
        label: { ar: 'إضافة منتج جديد', en: 'Add Product' },
        href: '/admin/products/new',
      },
      {
        id: 'categories',
        icon: Tags,
        label: { ar: 'الأقسام والتصنيفات', en: 'Categories' },
        href: '/admin/categories',
      },
    ],
  },
  {
    title: { ar: 'المتجر والتسويق', en: 'Store & Marketing' },
    items: [
      {
        id: 'coupons',
        icon: Ticket,
        label: { ar: 'الكوبونات والخصومات', en: 'Coupons' },
        href: '/admin/coupons',
      },
      {
        id: 'notifications',
        icon: Bell,
        label: { ar: 'إشعارات التطبيق', en: 'Push Notifications' },
        href: '/admin/notifications',
      },
      {
        id: 'pixels',
        icon: Radio,
        label: { ar: 'البيكسل وكتالوج الإعلانات', en: 'Pixels & Catalog' },
        href: '/admin/pixels',
      },
      {
        id: 'reviews',
        icon: Star,
        label: { ar: 'تقييمات العملاء', en: 'Reviews' },
        href: '/admin/reviews',
      },
      {
        id: 'homepage',
        icon: Home,
        label: { ar: 'الصفحة الرئيسية', en: 'Homepage' },
        href: '/admin/homepage',
      },
      {
        id: 'pages',
        icon: FileText,
        label: { ar: 'صفحات الموقع', en: 'Pages' },
        href: '/admin/pages',
      },
    ],
  },
  {
    title: { ar: 'الإعدادات', en: 'Settings' },
    items: [
      {
        id: 'shipping',
        icon: Truck,
        label: { ar: 'الشحن والمحافظات', en: 'Shipping' },
        href: '/admin/shipping',
      },
      {
        id: 'payments',
        icon: CreditCard,
        label: { ar: 'طرق الدفع', en: 'Payments' },
        href: '/admin/settings/payments',
      },
      {
        id: 'settings',
        icon: Settings,
        label: { ar: 'إعدادات المتجر والتواصل', en: 'Store Settings' },
        href: '/admin/settings',
      },
      {
        id: 'users',
        icon: Shield,
        label: { ar: 'المشرفون', en: 'Admins' },
        href: '/admin/users',
      },
    ],
  },
];

interface AdminSidebarProps {
  locale: Locale;
}

export function AdminSidebar({ locale }: AdminSidebarProps) {
  const isAr = locale === 'ar';
  const pathname = usePathname();
  const [expanded, setExpanded] = useState<string[]>(['orders']);
  const [isOpen, setIsOpen] = useState(false);
  const [abandonedCount, setAbandonedCount] = useState(0);
  const [liveOrders, setLiveOrders] = useState<Array<{ id: string; status?: string; createdAt?: string }>>([]);
  const [seenIds, setSeenIds] = useState<Set<string>>(() => getSeenOrderIds());

  // Keep seen orders synced across sidebar, header, and orders table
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

  // Live count of uncontacted abandoned carts + real-time orders listener for Today's Orders pulsing counter
  useEffect(() => {
    let active = true;
    let unsubAbandoned: (() => void) | null = null;
    let unsubOrders: (() => void) | null = null;

    // Fetch accurate abandoned cart badge count via authenticated API immediately
    const fetchAbandonedCountFromApi = async () => {
      try {
        const headers = await getAdminAuthHeaders();
        const res = await fetch('/api/abandoned-carts', { cache: 'no-store', headers });
        if (res.ok) {
          const json = await res.json();
          if (active && json?.success && Array.isArray(json.carts) && !json.fallbackToClient) {
            const count = json.carts.filter((c: any) => !c?.status || c.status === 'abandoned').length;
            setAbandonedCount(count);
          }
        }
      } catch {}
    };

    const attachListeners = () => {
      unsubAbandoned?.();
      unsubOrders?.();
      const activeDb = adminAuth.currentUser ? adminClientDb : db;

      unsubAbandoned = onSnapshot(
        collection(activeDb, COLLECTIONS.ABANDONED_CARTS),
        (snap) => {
          let count = 0;
          snap.forEach((d) => {
            const st = d.data()?.status;
            if (!st || st === 'abandoned') count++;
          });
          setAbandonedCount(count);
        },
        () => {}
      );

      unsubOrders = onSnapshot(
        collection(activeDb, COLLECTIONS.ORDERS),
        (snap) => {
          const rows: Array<{ id: string; status?: string; createdAt?: string }> = [];
          snap.forEach((d) => {
            const data = d.data();
            rows.push({
              id: d.id,
              status: data?.status,
              createdAt: data?.createdAt,
            });
          });
          setLiveOrders(rows);
        },
        () => {}
      );
    };

    fetchAbandonedCountFromApi();
    attachListeners();
    const unsubAuth = onAuthStateChanged(adminAuth, () => {
      attachListeners();
      fetchAbandonedCountFromApi();
    });

    return () => {
      active = false;
      unsubAuth();
      unsubAbandoned?.();
      unsubOrders?.();
    };
  }, []);

  const todayOrdersTotal = liveOrders.filter(
    (o) => o.status !== 'cancelled' && isSameLocalDay(o.createdAt)
  ).length;

  const unopenedTodayCount = liveOrders.filter(
    (o) => o.status === 'new' && isSameLocalDay(o.createdAt) && !seenIds.has(o.id)
  ).length;

  const unopenedNewCount = liveOrders.filter(
    (o) => o.status === 'new' && !seenIds.has(o.id)
  ).length;

  const todayAlertBadgeCount = unopenedTodayCount > 0 ? unopenedTodayCount : unopenedNewCount;
  const hasUnopenedOrders = todayAlertBadgeCount > 0;

  // Listen for the hamburger button in AdminHeader to open this drawer on mobile
  useEffect(() => {
    const handler = () => setIsOpen((prev) => !prev);
    window.addEventListener('toggle-admin-sidebar', handler);
    return () => window.removeEventListener('toggle-admin-sidebar', handler);
  }, []);

  // Close mobile sidebar when navigating
  useEffect(() => {
    setIsOpen(false);
  }, [pathname]);

  const toggle = (id: string) => {
    setExpanded((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const isActive = (href: string) => {
    const cleanHref = href.split('?')[0];
    const full = `/${locale}${cleanHref}`;
    if (cleanHref === '/admin' || cleanHref === '/admin/products') {
      return pathname === full;
    }
    return pathname === full || pathname.startsWith(full + '/');
  };

  const SidebarContent = ({ onClose }: { onClose?: () => void }) => (
    <div className="flex flex-col h-full bg-[var(--card-bg)] text-[var(--text-main)]">
      {/* Brand Header */}
      <div className="px-5 py-5 border-b border-[var(--border-color)] flex items-center justify-between">
        <div>
          <GivoraLogo className="h-7" />
          <span className="text-[11px] font-bold tracking-wider text-[var(--text-secondary)] block mt-1">
            {isAr ? 'لوحة إدارة جيفورا' : 'Givora Admin'}
          </span>
        </div>
      </div>

      {/* Nav Groups */}
      <nav className="flex-1 p-3.5 overflow-y-auto space-y-5">
        {NAV_GROUPS.map((group, gIdx) => (
          <div key={gIdx} className="space-y-1">
            <span className="px-3 text-[11px] font-black uppercase tracking-wider text-[var(--text-secondary)]/80 block mb-1.5">
              {group.title[locale]}
            </span>

            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const label = item.label[locale];
                const active = isActive(item.href);
                const hasChildren = item.children && item.children.length > 0;
                const isExpanded = expanded.includes(item.id);

                return (
                  <li key={item.id}>
                    {hasChildren ? (
                      <>
                        <button
                          type="button"
                          onClick={() => toggle(item.id)}
                          className={cn(
                            'w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-bold transition-all duration-150 cursor-pointer',
                            active
                              ? 'bg-[var(--text-main)] text-[var(--bg-main)] shadow-xs'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-main)] hover:bg-[var(--bg-secondary)]'
                          )}
                        >
                          <Icon className="h-4 w-4 flex-shrink-0" />
                          <span className="flex-1 text-start leading-snug">{label}</span>
                          {item.id === 'orders' && hasUnopenedOrders && (
                            <span className="relative inline-flex items-center justify-center me-1">
                              <span className="absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-75 animate-ping" />
                              <span className="relative min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[10px] font-black inline-flex items-center justify-center shadow-sm">
                                {todayAlertBadgeCount}
                              </span>
                            </span>
                          )}
                          {isExpanded ? (
                            <ChevronDown className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" />
                          )}
                        </button>

                        {isExpanded && (
                          <ul className="ms-5 mt-1 space-y-0.5 border-s-2 border-[var(--border-color)] ps-3">
                            {item.children!.map((child) => {
                              const isTodayChild = child.href.includes('tab=today');
                              return (
                                <li key={child.href}>
                                  <Link
                                    href={`/${locale}${child.href}`}
                                    onClick={onClose}
                                    className={cn(
                                      'flex items-center justify-between gap-2 px-3 py-2 rounded-md text-xs sm:text-sm font-semibold transition-colors',
                                      pathname === `/${locale}${child.href.split('?')[0]}` && !child.href.includes('?')
                                        ? 'text-[var(--text-main)] font-extrabold bg-[var(--bg-secondary)]'
                                        : isTodayChild && hasUnopenedOrders
                                        ? 'text-red-600 dark:text-red-400 font-extrabold bg-red-500/10 border border-red-500/25'
                                        : 'text-[var(--text-secondary)] hover:text-[var(--text-main)] hover:bg-[var(--bg-secondary)]'
                                    )}
                                  >
                                    <span>{child.label[locale]}</span>
                                    {isTodayChild && hasUnopenedOrders ? (
                                      <span className="relative inline-flex items-center justify-center shrink-0">
                                        <span className="absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-80 animate-ping" />
                                        <span className="relative min-w-[22px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[10px] font-black inline-flex items-center justify-center shadow-sm">
                                          {todayAlertBadgeCount}
                                        </span>
                                      </span>
                                    ) : isTodayChild && todayOrdersTotal > 0 ? (
                                      <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-emerald-600/15 text-emerald-700 dark:text-emerald-400 text-[10px] font-black inline-flex items-center justify-center shrink-0">
                                        {todayOrdersTotal}
                                      </span>
                                    ) : null}
                                  </Link>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </>
                    ) : (
                      <Link
                        href={`/${locale}${item.href}`}
                        onClick={onClose}
                        className={cn(
                          'flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-bold transition-all duration-150',
                          active
                            ? 'bg-[var(--text-main)] text-[var(--bg-main)] shadow-xs'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-main)] hover:bg-[var(--bg-secondary)]'
                        )}
                      >
                        <Icon className="h-4 w-4 flex-shrink-0" />
                        <span className="flex-1 leading-snug">{label}</span>
                        {item.id === 'abandoned-carts' && abandonedCount > 0 && (
                          <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-amber-500 text-neutral-950 text-[10px] font-black inline-flex items-center justify-center">
                            {abandonedCount}
                          </span>
                        )}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 bg-[var(--card-bg)] border-e border-[var(--border-color)] h-screen sticky top-0 flex-shrink-0">
        <SidebarContent />
      </aside>

      {/* Mobile Sidebar Overlay */}
      {isOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setIsOpen(false)} />
          <aside className="relative flex flex-col w-72 bg-[var(--card-bg)] h-full overflow-auto z-10 shadow-2xl">
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="absolute top-4 end-4 p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-main)] hover:bg-[var(--bg-secondary)] rounded-md transition-colors z-10"
              aria-label={isAr ? 'إغلاق القائمة' : 'Close menu'}
            >
              <X className="h-5 w-5" />
            </button>
            <SidebarContent onClose={() => setIsOpen(false)} />
          </aside>
        </div>
      )}
    </>
  );
}
