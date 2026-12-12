'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { Bell, Globe, ExternalLink, ChevronDown, LogOut, ShieldCheck, Menu, Download } from 'lucide-react';
import { signOut, onAuthStateChanged } from 'firebase/auth';
import { collection, onSnapshot } from 'firebase/firestore';
import { adminAuth, adminClientDb, db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getSeenOrderIds, SEEN_ORDERS_EVENT } from '@/lib/admin/seen-orders';
import { ThemeSwitcher } from '@/components/shared/theme-switcher';
import { usePwa } from '@/lib/store/pwa-context';
import type { Locale, AdminRole } from '@/types';

export function AdminHeader({ locale }: { locale: Locale }) {
  const isAr = locale === 'ar';
  const router = useRouter();
  const pathname = usePathname();
  const otherLocale = locale === 'ar' ? 'en' : 'ar';
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    setSearchQuery(typeof window !== 'undefined' ? window.location.search : '');
  }, [pathname]);

  const baseSwitchPath = pathname.replace(/^\/(ar|en)(?=\/|$)/, `/${otherLocale}`);
  const switchPath = `${baseSwitchPath}${searchQuery}`;

  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [adminUser, setAdminUser] = useState<{ email: string; role: AdminRole } | null>(null);
  const [newOrderIds, setNewOrderIds] = useState<string[]>([]);
  const [seenIds, setSeenIds] = useState<Set<string>>(() => getSeenOrderIds());
  const { isStandalone, triggerInstall } = usePwa();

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
    let unsubOrders: (() => void) | null = null;
    const attach = () => {
      unsubOrders?.();
      const activeDb = adminAuth.currentUser ? adminClientDb : db;
      unsubOrders = onSnapshot(
        collection(activeDb, COLLECTIONS.ORDERS),
        (snap) => {
          const ids: string[] = [];
          snap.forEach((d) => {
            if (d.data()?.status === 'new') ids.push(d.id);
          });
          setNewOrderIds(ids);
        },
        () => {}
      );
    };
    attach();
    const unsubAuth = onAuthStateChanged(adminAuth, () => attach());
    return () => {
      unsubAuth();
      unsubOrders?.();
    };
  }, []);

  const unopenedOrdersCount = newOrderIds.filter((id) => !seenIds.has(id)).length;

  useEffect(() => {
    try {
      const cached = sessionStorage.getItem('givora_admin_user');
      if (cached) {
        setAdminUser(JSON.parse(cached));
        return;
      }
    } catch {}

    fetch('/api/admin/auth/me')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.authenticated && data.user) {
          setAdminUser(data.user);
          try {
            sessionStorage.setItem('givora_admin_user', JSON.stringify(data.user));
          } catch {}
        }
      })
      .catch(() => {});
  }, []);

  const handleSignOut = async () => {
    try {
      setUserMenuOpen(false);
      try {
        sessionStorage.removeItem('givora_admin_user');
      } catch {}
      await fetch('/api/admin/auth/logout', { method: 'POST' });
      await signOut(adminAuth);
      router.push(`/${locale}/admin/login`);
      router.refresh();
    } catch (err) {
      console.error('Sign out error:', err);
      router.push(`/${locale}/admin/login`);
    }
  };

  const displayEmail = adminUser?.email || 'admin@givora.com';
  const displayRole = adminUser?.role || 'super_admin';
  const initial = displayEmail.charAt(0).toUpperCase();

  return (
    <header className="h-14 bg-[var(--card-bg)] border-b border-[var(--border-color)] flex items-center justify-between px-3 sm:px-6 gap-2 sm:gap-4 sticky top-0 z-30">
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        {/* Mobile hamburger — fires custom event picked up by AdminSidebar */}
        <button
          className="relative lg:hidden p-2 text-[var(--text-secondary)] hover:text-[var(--text-main)] hover:bg-[var(--bg-secondary)] rounded-md transition-colors border border-[var(--border-color)]"
          aria-label={isAr ? 'فتح القائمة' : 'Open menu'}
          onClick={() => window.dispatchEvent(new CustomEvent('toggle-admin-sidebar'))}
        >
          <Menu className="h-5 w-5" />
          {unopenedOrdersCount > 0 && (
            <span className="absolute -top-1.5 -end-1.5 inline-flex items-center justify-center">
              <span className="absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-80 animate-ping" />
              <span className="relative min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-black inline-flex items-center justify-center shadow-sm">
                {unopenedOrdersCount}
              </span>
            </span>
          )}
        </button>

        <span className="text-xs font-medium text-[var(--text-secondary)] hidden sm:inline-block">
          {isAr ? 'لوحة تحكم متجر جيفورا' : 'Givora Administration'}
        </span>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {/* Private Admin App Install Button (hidden once opened in standalone app) */}
        {!isStandalone && (
          <button
            type="button"
            onClick={() => triggerInstall('admin')}
            className="flex items-center gap-1.5 text-xs font-bold bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 hover:opacity-90 transition-opacity px-2.5 sm:px-3 py-1.5 rounded-sm border border-[#D4AF37]/40 cursor-pointer"
            title={isAr ? 'تثبيت تطبيق لوحة التحكم الخاص' : 'Install Private Admin App'}
          >
            <Download className="h-3.5 w-3.5 text-[#D4AF37]" />
            <span className="hidden sm:inline">{isAr ? 'تثبيت تطبيق الإدارة' : 'Admin App'}</span>
          </button>
        )}

        {/* Store link */}
        <Link
          href={`/${locale}`}
          target="_blank"
          className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-main)] transition-colors px-2 sm:px-3 py-1.5 rounded-sm hover:bg-[var(--bg-secondary)] border border-[var(--border-color)]"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          <span className="hidden md:inline">{isAr ? 'زيارة المتجر' : 'Visit Store'}</span>
        </Link>

        {/* Theme Switcher */}
        <ThemeSwitcher />

        {/* Language switcher */}
        <Link
          href={switchPath}
          className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-main)] transition-colors px-2.5 py-1.5 rounded-sm hover:bg-[var(--bg-secondary)] border border-[var(--border-color)]"
        >
          <Globe className="h-3.5 w-3.5" />
          <span>{otherLocale === 'ar' ? 'عربي' : 'EN'}</span>
        </Link>

        {/* Notifications / Unopened Orders Quick Bell */}
        <Link
          href={unopenedOrdersCount > 0 ? `/${locale}/admin/orders?tab=today` : `/${locale}/admin/notifications`}
          className={`relative p-2 transition-colors rounded-sm border ${
            unopenedOrdersCount > 0
              ? 'bg-red-500/10 border-red-500/40 text-red-600 dark:text-red-400'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-main)] hover:bg-[var(--bg-secondary)] border-[var(--border-color)]'
          }`}
          aria-label={isAr ? 'الإشعارات' : 'Notifications'}
          title={
            unopenedOrdersCount > 0
              ? isAr
                ? `لديك ${unopenedOrdersCount} طلب جديد لم يُفتح بعد!`
                : `You have ${unopenedOrdersCount} unopened new orders!`
              : isAr
              ? 'مركز الإشعارات وتنبيهات الطلبات'
              : 'Push Notifications Center'
          }
        >
          <Bell className={`h-4 w-4 ${unopenedOrdersCount > 0 ? 'animate-bounce' : ''}`} />
          {unopenedOrdersCount > 0 ? (
            <span className="absolute -top-1.5 -end-1.5 inline-flex items-center justify-center">
              <span className="absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-80 animate-ping" />
              <span className="relative min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-black inline-flex items-center justify-center shadow-sm">
                {unopenedOrdersCount}
              </span>
            </span>
          ) : (
            <span className="absolute top-1 end-1 w-2 h-2 rounded-full bg-emerald-500" />
          )}
        </Link>

        {/* Admin user menu */}
        <div className="relative">
          <button
            onClick={() => setUserMenuOpen(!userMenuOpen)}
            className="flex items-center gap-2 px-2.5 py-1 rounded-sm hover:bg-[var(--bg-secondary)] border border-[var(--border-color)] transition-colors"
          >
            <div className="w-6 h-6 rounded-full bg-[var(--text-main)] text-[var(--bg-main)] flex items-center justify-center font-mono text-xs font-bold">
              {initial}
            </div>
            <div className="text-start hidden sm:block">
              <span className="text-sm font-semibold text-[var(--text-main)] block leading-tight max-w-[140px] truncate">
                {displayEmail.split('@')[0]}
              </span>
              <span className="text-xs text-[var(--text-secondary)] block capitalize font-medium">
                {displayRole.replace('_', ' ')}
              </span>
            </div>
            <ChevronDown className="h-3 w-3 text-[var(--text-secondary)]" />
          </button>

          {userMenuOpen && (
            <div className="absolute end-0 mt-1.5 w-60 rounded-sm bg-[var(--card-bg)] border border-[var(--border-color)] shadow-xl p-1 z-50 text-sm">
              <div className="px-3 py-2.5 border-b border-[var(--border-color)] mb-1">
                <p className="font-bold text-[var(--text-main)] text-sm">
                  {isAr ? 'مدير متجر جيفورا' : 'Givora Administrator'}
                </p>
                <p className="text-xs text-[var(--text-secondary)] truncate">{displayEmail}</p>
                <span className="inline-block mt-1.5 text-xs font-mono uppercase px-2 py-0.5 rounded bg-[var(--bg-secondary)] text-[var(--text-secondary)] font-semibold">
                  {displayRole}
                </span>
              </div>

              <Link
                href={`/${locale}/admin/users`}
                onClick={() => setUserMenuOpen(false)}
                className="flex items-center gap-2 px-3 py-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-main)] hover:bg-[var(--bg-secondary)] transition-colors"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>{isAr ? 'إدارة الصلاحيات' : 'Manage Permissions'}</span>
              </Link>

              <button
                type="button"
                onClick={handleSignOut}
                className="w-full text-start flex items-center gap-2 px-3 py-1.5 rounded text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors mt-1 pt-1 border-t border-[var(--border-color)]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>{isAr ? 'تسجيل الخروج' : 'Sign Out'}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
