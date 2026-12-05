import type { Metadata } from 'next';
import { AdminShell } from '@/components/admin/layout/admin-shell';
import type { Locale } from '@/types';

export const metadata: Metadata = {
  title: {
    default: 'GIVORA Admin | لوحة التحكم',
    template: '%s | GIVORA Admin',
  },
  manifest: '/admin-manifest.webmanifest',
  applicationName: 'GIVORA Admin',
  icons: {
    icon: [
      { url: '/admin-icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/admin-icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/admin-apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    title: 'GIVORA Admin',
    statusBarStyle: 'black-translucent',
  },
  robots: {
    index: false,
    follow: false,
  },
};

type Props = {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
};

export default async function AdminLayout({ children, params }: Props) {
  const { locale } = await params;

  return (
    <AdminShell locale={locale as Locale}>
      {children}
    </AdminShell>
  );
}
