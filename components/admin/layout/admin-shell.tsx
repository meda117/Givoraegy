'use client';
import { usePathname } from 'next/navigation';
import { AdminSidebar } from './admin-sidebar';
import { AdminHeader } from './admin-header';
import { AdminPushSync } from './admin-push-sync';
import { AdminMobileNav } from './admin-mobile-nav';
import type { Locale } from '@/types';

interface AdminShellProps {
  children: React.ReactNode;
  locale: Locale;
}

export function AdminShell({ children, locale }: AdminShellProps) {
  const pathname = usePathname();
  const isLoginPage = pathname.includes('/admin/login');

  if (isLoginPage) {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen bg-[var(--bg-main)] text-[var(--text-main)] flex">
      <AdminSidebar locale={locale} />
      <div className="flex-1 flex flex-col min-w-0">
        <AdminHeader locale={locale} />
        <main className="flex-1 p-3 sm:p-5 lg:p-6 pb-24 lg:pb-6 overflow-x-hidden">
          <AdminPushSync />
          {children}
        </main>
        <AdminMobileNav locale={locale} />
      </div>
    </div>
  );
}
