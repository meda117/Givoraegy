'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard, Package, Tags, ShoppingCart, Users,
  Ticket, Home, Truck, Star, Bell, Globe, Settings,
  ChevronDown, ChevronRight, Sparkles, FileText, Shield,
  Image as ImageIcon, X, Menu, Box, Layers, CreditCard
} from 'lucide-react';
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
    badge?: string;
    children?: { label: { ar: string; en: string }; href: string }[];
  }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: { ar: 'الرئيسية', en: 'Main' },
    items: [
      {
        id: 'overview',
        icon: LayoutDashboard,
        label: { ar: 'نظرة عامة', en: 'Overview' },
        href: '/admin',
      },
    ],
  },
  {
    title: { ar: 'المتجر', en: 'Store' },
    items: [
      {
        id: 'products',
        icon: Package,
        label: { ar: 'المنتجات', en: 'Products' },
        href: '/admin/products',
        children: [
          { label: { ar: 'كل المنتجات', en: 'All Products' }, href: '/admin/products' },
          { label: { ar: 'إضافة منتج', en: 'Add Product' }, href: '/admin/products/new' },
          { label: { ar: 'بوكسات الهدايا', en: 'Gift Boxes' }, href: '/admin/products/gift-boxes' },
        ],
      },
      {
        id: 'categories',
        icon: Tags,
        label: { ar: 'التصنيفات', en: 'Categories' },
        href: '/admin/categories',
      },
      {
        id: 'customization',
        icon: Sparkles,
        label: { ar: 'نماذج التخصيص', en: 'Customization' },
        href: '/admin/customization',
      },
    ],
  },
  {
    title: { ar: 'الطلبات', en: 'Orders' },
    items: [
      {
        id: 'orders',
        icon: ShoppingCart,
        label: { ar: 'الطلبات والمبيعات', en: 'Orders' },
        href: '/admin/orders',
        children: [
          { label: { ar: 'كل الطلبات', en: 'All Orders' }, href: '/admin/orders' },
          { label: { ar: 'طلبات اليوم', en: "Today's Orders" }, href: '/admin/orders?tab=today' },
          { label: { ar: 'سجل الطلبات', en: 'Orders Archive' }, href: '/admin/orders?tab=history' },
        ],
      },
    ],
  },
  {
    title: { ar: 'العملاء', en: 'Customers' },
    items: [
      {
        id: 'customers',
        icon: Users,
        label: { ar: 'العملاء', en: 'Customers' },
        href: '/admin/customers',
      },
    ],
  },
  {
    title: { ar: 'التسويق', en: 'Marketing' },
    items: [
      {
        id: 'coupons',
        icon: Ticket,
        label: { ar: 'الكوبونات', en: 'Coupons' },
        href: '/admin/coupons',
      },
      {
        id: 'banners',
        icon: ImageIcon,
        label: { ar: 'البانرات الإعلانية', en: 'Banners' },
        href: '/admin/homepage#banners',
      },
      {
        id: 'reviews',
        icon: Star,
        label: { ar: 'التقييمات', en: 'Reviews' },
        href: '/admin/reviews',
      },
      {
        id: 'notifications',
        icon: Bell,
        label: { ar: 'الإشعارات', en: 'Notifications' },
        href: '/admin/notifications',
      },
    ],
  },
  {
    title: { ar: 'إدارة الموقع', en: 'Site Management' },
    items: [
      {
        id: 'homepage',
        icon: Home,
        label: { ar: 'الصفحة الرئيسية', en: 'Homepage' },
        href: '/admin/homepage',
      },
      {
        id: 'pages',
        icon: FileText,
        label: { ar: 'الصفحات', en: 'Pages' },
        href: '/admin/pages',
      },
      {
        id: 'media',
        icon: Layers,
        label: { ar: 'مكتبة الوسائط', en: 'Media Library' },
        href: '/admin/media',
      },
      {
        id: 'seo',
        icon: Globe,
        label: { ar: 'تهيئة SEO', en: 'SEO' },
        href: '/admin/seo',
      },
    ],
  },
  {
    title: { ar: 'الإعدادات', en: 'Settings' },
    items: [
      {
        id: 'payments',
        icon: CreditCard,
        label: { ar: 'طرق الدفع', en: 'Payment Methods' },
        href: '/admin/settings/payments',
      },
      {
        id: 'shipping',
        icon: Truck,
        label: { ar: 'الشحن والمحافظات', en: 'Shipping' },
        href: '/admin/shipping',
      },
      {
        id: 'settings',
        icon: Settings,
        label: { ar: 'إعدادات المتجر', en: 'Store Settings' },
        href: '/admin/settings',
      },
      {
        id: 'users',
        icon: Shield,
        label: { ar: 'المشرفون', en: 'Admin Users' },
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
  const [expanded, setExpanded] = useState<string[]>(['products']);
  const [isOpen, setIsOpen] = useState(false);

  // Listen for the hamburger button in AdminHeader to open this drawer on mobile
  useEffect(() => {
    const handler = () => setIsOpen(prev => !prev);
    window.addEventListener('toggle-admin-sidebar', handler);
    return () => window.removeEventListener('toggle-admin-sidebar', handler);
  }, []);

  // Close sidebar when navigating on mobile
  useEffect(() => {
    setIsOpen(false);
  }, [pathname]);

  const toggle = (id: string) => {
    setExpanded(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const isActive = (href: string) => {
    const full = `/${locale}${href}`;
    return pathname === full || (href !== '/admin' && pathname.startsWith(full));
  };

  const SidebarContent = ({ onClose }: { onClose?: () => void }) => (
    <div className="flex flex-col h-full bg-[var(--card-bg)] text-[var(--text-main)]">
      {/* Brand Header */}
      <div className="p-6 border-b border-[var(--border-color)] flex items-center justify-between">
        <div>
          <GivoraLogo className="h-7" />
          <span className="text-xs font-bold uppercase tracking-widest text-[var(--text-secondary)] block mt-1">
            {isAr ? 'لوحة الإدارة الرئيسية' : 'Admin Workspace'}
          </span>
        </div>
      </div>

      {/* Nav Groups */}
      <nav className="flex-1 p-3.5 overflow-y-auto space-y-6">
        {NAV_GROUPS.map((group, gIdx) => (
          <div key={gIdx} className="space-y-1.5">
            <span className="px-3 text-xs sm:text-[13px] font-black uppercase tracking-wider text-[var(--text-secondary)] block mb-2">
              {group.title[locale]}
            </span>

            <ul className="space-y-1">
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
                          onClick={() => toggle(item.id)}
                          className={cn(
                            'w-full flex items-center gap-3 px-3.5 py-3 rounded-md text-[15px] sm:text-base font-extrabold transition-all duration-150',
                            active
                              ? 'bg-[var(--text-main)] text-[var(--bg-main)] shadow-xs'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-main)] hover:bg-[var(--bg-secondary)]'
                          )}
                        >
                          <Icon className="h-5 w-5 flex-shrink-0" />
                          <span className="flex-1 text-start leading-snug">{label}</span>
                          {item.badge && (
                            <span className="bg-emerald-500 text-white text-xs px-2.5 py-0.5 rounded-full font-bold">
                              {item.badge}
                            </span>
                          )}
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4 rtl:rotate-180" />
                          )}
                        </button>

                        {isExpanded && (
                          <ul className="ms-6 mt-1 space-y-1 border-s-2 border-[var(--border-color)] ps-3">
                            {item.children!.map((child) => (
                              <li key={child.href}>
                                <Link
                                  href={`/${locale}${child.href}`}
                                  prefetch={true}
                                  className={cn(
                                    'block px-3 py-2.5 rounded-md text-sm sm:text-[15px] font-bold transition-colors',
                                    isActive(child.href)
                                      ? 'text-[var(--text-main)] font-black bg-[var(--bg-secondary)]'
                                      : 'text-[var(--text-secondary)] hover:text-[var(--text-main)] hover:bg-[var(--bg-secondary)]'
                                  )}
                                >
                                  {child.label[locale]}
                                </Link>
                              </li>
                            ))}
                          </ul>
                        )}
                      </>
                    ) : (
                      <Link
                        href={`/${locale}${item.href}`}
                        prefetch={true}
                        className={cn(
                          'flex items-center gap-3 px-3.5 py-3 rounded-md text-[15px] sm:text-base font-extrabold transition-all duration-150',
                          active
                            ? 'bg-[var(--text-main)] text-[var(--bg-main)] shadow-xs'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-main)] hover:bg-[var(--bg-secondary)]'
                        )}
                      >
                        <Icon className="h-5 w-5 flex-shrink-0" />
                        <span className="flex-1 leading-snug">{label}</span>
                        {item.badge && (
                          <span className="bg-emerald-500 text-white text-xs px-2.5 py-0.5 rounded-full font-bold">
                            {item.badge}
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
      <aside className="hidden lg:flex flex-col w-72 bg-[var(--card-bg)] border-e border-[var(--border-color)] h-screen sticky top-0 flex-shrink-0">
        <SidebarContent />
      </aside>

      {/* Mobile Sidebar Overlay */}
      {isOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setIsOpen(false)} />
          <aside className="relative flex flex-col w-72 bg-[var(--card-bg)] h-full overflow-auto z-10 shadow-2xl">
            <button
              onClick={() => setIsOpen(false)}
              className="absolute top-4 end-4 p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-main)] hover:bg-[var(--bg-secondary)] rounded-md transition-colors"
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
