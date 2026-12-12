import { Suspense } from 'react';
import { StoreHeader } from '@/components/store/layout/header';
import { StoreFooter } from '@/components/store/layout/footer';
import { AnnouncementBar, type AnnouncementBarConfig } from '@/components/store/layout/announcement-bar';
import { AppSplashScreen } from '@/components/store/pwa/app-splash-screen';
import { AppAuthGate } from '@/components/store/pwa/app-auth-gate';
import { PushOptInBanner } from '@/components/store/pwa/push-opt-in-banner';
import { MobileBottomNav } from '@/components/store/pwa/mobile-bottom-nav';
import { MarketingPixelScripts } from '@/components/store/marketing/pixel-scripts';
import { StoreDeferredOverlays } from '@/components/store/layout/deferred-overlays';
import { TrafficTracker } from '@/components/store/analytics/traffic-tracker';
import { AbandonedCartTracker } from '@/components/store/analytics/abandoned-cart-tracker';
import { getWebsiteSettingRest } from '@/lib/firebase/rest';
import type { MarketingPixelsConfig } from '@/lib/marketing/pixels';
import type { MainCategoryConfig } from '@/types';

export const revalidate = 120;

export interface StoreGlobalSettings {
  siteNameAr?: string;
  siteNameEn?: string;
  contactEmail?: string;
  contactPhone?: string;
  whatsapp?: string;
  facebookUrl?: string;
  instagramUrl?: string;
  tiktokUrl?: string;
  maintenanceMode?: boolean;
  allowGuestCheckout?: boolean;
  socialProofEnabled?: boolean;
  liveViewersEnabled?: boolean;
}

export default async function StoreLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const loc = locale === 'en' ? 'en' : 'ar';
  const isAr = loc === 'ar';

  const [initialAnnouncement, initialGlobal, initialPixels, mainCatsDoc] = await Promise.all([
    getWebsiteSettingRest<AnnouncementBarConfig>('announcement_bar'),
    getWebsiteSettingRest<StoreGlobalSettings>('global'),
    getWebsiteSettingRest<MarketingPixelsConfig>('pixels'),
    getWebsiteSettingRest<{ items?: MainCategoryConfig[] }>('main_categories'),
  ]);

  const initialCategories =
    Array.isArray(mainCatsDoc?.items) && mainCatsDoc.items.length > 0
      ? mainCatsDoc.items
          .filter((c) => c.isVisible !== false)
          .sort((a, b) => (a.order || 0) - (b.order || 0))
      : undefined;

  if (initialGlobal?.maintenanceMode === true) {
    return (
      <div className="min-h-screen bg-[#09090B] text-white flex flex-col items-center justify-center px-6 text-center">
        <div className="max-w-md space-y-5">
          <div className="text-2xl font-black tracking-[0.28em] uppercase">GIVORA</div>
          <div className="w-12 h-0.5 bg-[#D4AF37] mx-auto" />
          <h1 className="text-2xl sm:text-3xl font-extrabold">
            {isAr ? 'المتجر تحت الصيانة مؤقتاً' : 'Store Temporarily Under Maintenance'}
          </h1>
          <p className="text-sm text-neutral-400 leading-relaxed">
            {isAr
              ? 'بنجهّز لكم تحديثات ومنتجات جديدة مميزة — هنرجعلكم في أقرب وقت ممكن.'
              : 'We are preparing exciting updates and fresh collections — we will be right back soon.'}
          </p>
          {(initialGlobal.whatsapp || initialGlobal.contactPhone) && (
            <p className="text-xs text-neutral-400 pt-2">
              {isAr ? 'للتواصل العاجل:' : 'For urgent inquiries:'}{' '}
              <span className="font-mono font-bold text-white" dir="ltr">
                {initialGlobal.whatsapp || initialGlobal.contactPhone}
              </span>
            </p>
          )}
        </div>
      </div>
    );
  }

  const siteOrigin = (
    process.env.NEXT_PUBLIC_APP_URL && !process.env.NEXT_PUBLIC_APP_URL.includes('localhost')
      ? process.env.NEXT_PUBLIC_APP_URL
      : 'https://www.givoraegy.com'
  ).replace(/\/$/, '');

  const orgSchema = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: initialGlobal?.siteNameEn || 'GIVORA',
    alternateName: initialGlobal?.siteNameAr || 'جيفورا',
    url: siteOrigin,
    logo: `${siteOrigin}/icon-512.png`,
    sameAs: [
      initialGlobal?.facebookUrl,
      initialGlobal?.instagramUrl,
      initialGlobal?.tiktokUrl,
    ].filter(Boolean),
  };

  const websiteSchema = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'GIVORA',
    url: siteOrigin,
    potentialAction: {
      '@type': 'SearchAction',
      target: `${siteOrigin}/${loc}/search?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(orgSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteSchema) }}
      />
      <MarketingPixelScripts initialPixels={initialPixels} />
      <Suspense fallback={null}>
        <TrafficTracker />
        <AbandonedCartTracker />
      </Suspense>
      <AppSplashScreen />
      <AppAuthGate />
      <PushOptInBanner />
      <AnnouncementBar initialConfig={initialAnnouncement} />
      <StoreHeader initialCategories={initialCategories} />
      <main className="min-h-screen">
        {children}
      </main>
      <StoreFooter initialGlobal={initialGlobal} initialCategories={initialCategories} />
      <StoreDeferredOverlays
        requireExplicitConsent={Boolean(initialPixels?.requireExplicitConsent)}
        socialProofEnabled={initialGlobal?.socialProofEnabled !== false}
        initialGlobal={initialGlobal}
      />
      <MobileBottomNav initialCategories={initialCategories} />
    </>
  );
}
