import { Suspense } from 'react';
import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { ToastProvider } from '@/components/ui/toast';
import { ThemeProvider } from '@/components/shared/theme-provider';
import { NavigationProgress } from '@/components/shared/navigation-progress';
import { CustomerAuthProvider } from '@/lib/store/customer-auth-context';
import { PwaProvider } from '@/lib/store/pwa-context';
import { NativeAndroidBridge } from '@/components/store/pwa/native-bridge';
import { RootDeferredOverlays } from '@/components/store/layout/deferred-overlays';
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

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const isAr = locale !== 'en';
  const pixels = await getWebsiteSettingRest<MarketingPixelsConfig>('pixels').catch(() => null);
  const metaVerification = extractMetaDomainVerificationCode(pixels?.meta?.domainVerification);

  return {
    title: {
      default: isAr
        ? 'Givora | جيفورا — متجر المنتجات التريندي المتنوعة وبوكسات الهدايا'
        : 'Givora — Trendy Lifestyle Products & Curated Gift Boxes in Egypt',
      template: '%s | Givora',
    },
    description: isAr
      ? 'جيفورا (Givora) متجر مصري عصري يضم تشكيلة واسعة ومتجددة من أجدد المنتجات التريندي والمميزة، بالإضافة لقسم خاص ببوكسات الهدايا وتوصيل سريع لكل محافظات مصر.'
      : 'Givora is a modern Egyptian online store featuring a curated collection of trendy products and signature gift boxes with fast delivery across all 27 governorates in Egypt.',
    keywords: isAr
      ? [
          'جيفورا',
          'Givora',
          'منتجات تريندي',
          'منتجات مميزة',
          'تسوق أونلاين مصر',
          'متجر إلكتروني مصر',
          'بوكسات هدايا',
          'عروض أونلاين مصر',
        ]
      : [
          'Givora',
          'trendy products Egypt',
          'gift boxes Egypt',
          'online shopping Egypt',
          'luxury gifts Cairo',
          'curated lifestyle store',
          'personalized gifts Egypt',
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
      title: isAr
        ? 'Givora | جيفورا — متجر المنتجات التريندي المتنوعة وبوكسات الهدايا في مصر'
        : 'Givora — Trendy Lifestyle Products & Curated Gift Boxes in Egypt',
      description: isAr
        ? 'اكتشف أجدد المنتجات التريندي المتنوعة وبوكسات الهدايا في جيفورا بأعلى جودة وتوصيل سريع لكل محافظات مصر.'
        : 'Discover the latest trendy products and curated gift boxes at Givora with fast nationwide delivery across Egypt.',
      siteName: isAr ? 'Givora | جيفورا' : 'Givora',
      type: 'website',
      locale: isAr ? 'ar_EG' : 'en_US',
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
      title: isAr
        ? 'Givora | جيفورا — متجر المنتجات التريندي المتنوعة'
        : 'Givora — Trendy Products & Curated Gift Boxes',
      description: isAr
        ? 'تشكيلة واسعة من أجدد المنتجات التريندي وبوكسات الهدايا — توصيل سريع لكل مصر.'
        : 'A curated selection of trendy products & signature gift boxes — fast delivery across Egypt.',
      images: ['/icon-512.png?v=3'],
    },
    robots: {
      index: true,
      follow: true,
    },
    alternates: {
      languages: {
        'x-default': '/ar',
        'ar': '/ar',
        'en': '/en',
      },
    },
  };
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;

  if (!['ar', 'en'].includes(locale)) notFound();

  const [messages, globalDoc, shippingDoc] = await Promise.all([
    getMessages(),
    getWebsiteSettingRest<{ appFirstOrderFreeShippingEnabled?: boolean }>('global').catch(() => null),
    getWebsiteSettingRest<{ appFirstOrderFreeShippingEnabled?: boolean }>('shipping').catch(() => null),
  ]);
  const initialAppPromoEnabled =
    globalDoc?.appFirstOrderFreeShippingEnabled === true &&
    shippingDoc?.appFirstOrderFreeShippingEnabled !== false;
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const fontClass = locale === 'ar' ? 'font-arabic' : 'font-sans';

  return (
    <html
      lang={locale}
      dir={dir}
      data-theme="light"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <head>
        <link
          rel="preload"
          href={locale === 'ar' ? '/fonts/alexandria-arabic.woff2' : '/fonts/plus-jakarta-sans-latin.woff2'}
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
      </head>
      <body
        suppressHydrationWarning
        className={`${fontClass} bg-[var(--bg-main)] text-[var(--text-main)] antialiased transition-colors duration-150`}
      >
        <ThemeProvider>
          <CustomerAuthProvider>
            <PwaProvider initialAppPromoEnabled={initialAppPromoEnabled}>
              <NextIntlClientProvider messages={messages} locale={locale}>
                <Suspense fallback={null}>
                  <NavigationProgress />
                </Suspense>
                {children}
                <NativeAndroidBridge />
                <RootDeferredOverlays locale={locale as 'ar' | 'en'} />
                <ToastProvider />
              </NextIntlClientProvider>
            </PwaProvider>
          </CustomerAuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
