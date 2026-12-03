import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { ToastProvider } from '@/components/ui/toast';
import { ThemeProvider } from '@/components/shared/theme-provider';
import { CustomerAuthProvider } from '@/lib/store/customer-auth-context';
import { CustomerAuthModal } from '@/components/store/auth/auth-modal';
import '../globals.css';

type Props = {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
};

export const metadata: Metadata = {
  title: {
    default: 'Givora | جيفورا — متجر المنتجات التريندي والإكسسوارات وبوكسات الهدايا',
    template: '%s | Givora',
  },
  description:
    'جيفورا (Givora) متجر مصري متنوع للمنتجات التريندي — إكسسوارات، مجّات، طرح، منتجات يومية شيك ومنتجات قابلة للتخصيص، بالإضافة لقسم خاص ببوكسات الهدايا وتوصيل سريع لكل محافظات مصر.',
  keywords: [
    'جيفورا',
    'Givora',
    'منتجات تريندي',
    'إكسسوارات',
    'مجّات',
    'طرح',
    'بوكسات هدايا',
    'تسوق أونلاين مصر',
    'متجر إلكتروني مصر',
  ],
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'),
  openGraph: {
    title: 'Givora | جيفورا — متجر المنتجات التريندي وبوكسات الهدايا في مصر',
    description:
      'اكتشف أجدد المنتجات التريندي، الإكسسوارات، المجّات، الطرح، وبوكسات الهدايا في جيفورا مع توصيل سريع لكل محافظات مصر.',
    siteName: 'Givora | جيفورا',
    type: 'website',
    locale: 'ar_EG',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Givora | جيفورا — متجر المنتجات التريندي وبوكسات الهدايا',
    description:
      'إكسسوارات، مجّات، طرح، منتجات تريندي وبوكسات هدايا — توصيل سريع لكل مصر.',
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

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;

  if (!['ar', 'en'].includes(locale)) notFound();

  const messages = await getMessages();
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const fontClass = locale === 'ar' ? 'font-arabic' : 'font-sans';

  return (
    <html lang={locale} dir={dir} data-scroll-behavior="smooth" suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className={`${fontClass} bg-[var(--bg-main)] text-[var(--text-main)] antialiased transition-colors duration-150`}
      >
        <ThemeProvider>
          <CustomerAuthProvider>
            <NextIntlClientProvider messages={messages} locale={locale}>
              {children}
              <CustomerAuthModal locale={locale as 'ar' | 'en'} />
              <ToastProvider />
            </NextIntlClientProvider>
          </CustomerAuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
