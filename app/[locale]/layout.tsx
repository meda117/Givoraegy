import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { ToastProvider } from '@/components/ui/toast';
import { ThemeProvider } from '@/components/shared/theme-provider';
import { CustomerAuthProvider } from '@/lib/store/customer-auth-context';
import { PwaProvider } from '@/lib/store/pwa-context';
import { AppInstallPrompt } from '@/components/store/pwa/app-install-prompt';
import { AppUpdateModal } from '@/components/store/pwa/app-update-modal';
import { NativeAndroidBridge } from '@/components/store/pwa/native-bridge';
import { CustomerAuthModal } from '@/components/store/auth/auth-modal';
import { getWebsiteSettingRest } from '@/lib/firebase/rest';
import {
  extractMetaDomainVerificationCode,
  type MarketingPixelsConfig,
} from '@/lib/marketing/pixels';
import '../globals.css';

export const viewport: Viewport = {
  themeColor: '#FFFFFF',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

type Props = {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
};

export async function generateMetadata(): Promise<Metadata> {
  const pixels = await getWebsiteSettingRest<MarketingPixelsConfig>('pixels').catch(() => null);
  const metaVerification = extractMetaDomainVerificationCode(pixels?.meta?.domainVerification);

  return {
    title: {
      default: 'Givora | جيفورا — متجر المنتجات التريندي المتنوعة وبوكسات الهدايا',
      template: '%s | Givora',
    },
    description:
      'جيفورا (Givora) متجر مصري عصري يضم تشكيلة واسعة ومتجددة من أجدد المنتجات التريندي والمميزة، بالإضافة لقسم خاص ببوكسات الهدايا وتوصيل سريع لكل محافظات مصر.',
    keywords: [
      'جيفورا',
      'Givora',
      'منتجات تريندي',
      'منتجات مميزة',
      'تسوق أونلاين مصر',
      'متجر إلكتروني مصر',
      'بوكسات هدايا',
      'عروض أونلاين مصر',
    ],
    applicationName: 'GIVORA',
    metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || 'https://www.givoraegy.com'),
    verification: {
      google: 'RqKokfAunkfPgqueHwpTb1mjXLm3oM2Jv_9EOkk5OCA',
      ...(metaVerification
        ? { other: { 'facebook-domain-verification': metaVerification } }
        : {}),
    },
    icons: {
      icon: [
        { url: '/icon.svg?v=3', type: 'image/svg+xml' },
        { url: '/favicon.ico?v=3', sizes: 'any' },
        { url: '/icon-192.png?v=3', sizes: '192x192', type: 'image/png' },
        { url: '/icon-512.png?v=3', sizes: '512x512', type: 'image/png' },
      ],
      shortcut: [{ url: '/favicon.ico?v=3' }],
      apple: [{ url: '/apple-touch-icon.png?v=3', sizes: '180x180', type: 'image/png' }],
    },
    appleWebApp: {
      capable: true,
      title: 'GIVORA',
      statusBarStyle: 'black-translucent',
    },
    openGraph: {
      title: 'Givora | جيفورا — متجر المنتجات التريندي المتنوعة وبوكسات الهدايا في مصر',
      description:
        'اكتشف أجدد المنتجات التريندي المتنوعة وبوكسات الهدايا في جيفورا بأعلى جودة وتوصيل سريع لكل محافظات مصر.',
      siteName: 'Givora | جيفورا',
      type: 'website',
      locale: 'ar_EG',
      images: [
        {
          url: '/icon-512.png?v=3',
          width: 512,
          height: 512,
          alt: 'GIVORA',
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: 'Givora | جيفورا — متجر المنتجات التريندي المتنوعة',
      description:
        'تشكيلة واسعة من أجدد المنتجات التريندي وبوكسات الهدايا — توصيل سريع لكل مصر.',
      images: ['/icon-512.png?v=3'],
    },
    robots: {
      index: true,
      follow: true,
    },
    alternates: {
      languages: {
        'ar': '/ar',
        'en': '/en',
      },
    },
  };
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;

  if (!['ar', 'en'].includes(locale)) notFound();

  const messages = await getMessages();
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const fontClass = locale === 'ar' ? 'font-arabic' : 'font-sans';

  return (
    <html lang={locale} dir={dir} data-theme="light" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className={`${fontClass} bg-[var(--bg-main)] text-[var(--text-main)] antialiased transition-colors duration-150`}
      >
        <ThemeProvider>
          <CustomerAuthProvider>
            <PwaProvider>
              <NextIntlClientProvider messages={messages} locale={locale}>
                {children}
                <NativeAndroidBridge />
                <AppUpdateModal />
                <CustomerAuthModal locale={locale as 'ar' | 'en'} />
                <AppInstallPrompt />
                <ToastProvider />
              </NextIntlClientProvider>
            </PwaProvider>
          </CustomerAuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
