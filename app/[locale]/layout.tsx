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
    default: 'Givora | جيفورا — متجر الهدايا وتنسيق البوكسات',
    template: '%s | Givora',
  },
  description: 'Givora — براند الهدايا المنسقة والمخصصة في مصر. بوكسات هدايا راقية، هدايا تريندي ومخصصة بالاسم والحفر وتوصيل لجميع المحافظات.',
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'),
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
