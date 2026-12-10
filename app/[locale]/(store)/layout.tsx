import { Suspense } from 'react';
import { StoreHeader } from '@/components/store/layout/header';
import { StoreFooter } from '@/components/store/layout/footer';
import { AnnouncementBar, type AnnouncementBarConfig } from '@/components/store/layout/announcement-bar';
import { FloatingConcierge } from '@/components/store/layout/floating-concierge';
import { AppSplashScreen } from '@/components/store/pwa/app-splash-screen';
import { AppAuthGate } from '@/components/store/pwa/app-auth-gate';
import { PushOptInBanner } from '@/components/store/pwa/push-opt-in-banner';
import { MobileBottomNav } from '@/components/store/pwa/mobile-bottom-nav';
import { MarketingPixelScripts } from '@/components/store/marketing/pixel-scripts';
import { SocialProofToast, type SocialProofProductItem } from '@/components/store/marketing/social-proof-toast';
import { TrafficTracker } from '@/components/store/analytics/traffic-tracker';
import { AbandonedCartTracker } from '@/components/store/analytics/abandoned-cart-tracker';
import { getWebsiteSettingRest, getAllProductsRest } from '@/lib/firebase/rest';
import { getPreferredProductSlug } from '@/lib/utils/short-slug';
import type { MarketingPixelsConfig } from '@/lib/marketing/pixels';

export const revalidate = 30;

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

export default async function StoreLayout({ children }: { children: React.ReactNode }) {
  const [initialAnnouncement, initialGlobal, initialPixels, catalogProducts] = await Promise.all([
    getWebsiteSettingRest<AnnouncementBarConfig>('announcement_bar'),
    getWebsiteSettingRest<StoreGlobalSettings>('global'),
    getWebsiteSettingRest<MarketingPixelsConfig>('pixels'),
    getAllProductsRest().catch(() => []),
  ]);

  const socialProofProducts: SocialProofProductItem[] = catalogProducts
    .map((p) => {
      const cover = p.images?.find((img) => img.isCover)?.url || p.images?.[0]?.url || '';
      const nameAr = typeof p.name === 'object' ? p.name?.ar || p.name?.en || '' : String(p.name || '');
      const nameEn = typeof p.name === 'object' ? p.name?.en || p.name?.ar || '' : String(p.name || '');
      return {
        id: p.id,
        nameAr,
        nameEn,
        slug: getPreferredProductSlug(p),
        image: typeof cover === 'string' ? cover : '',
      };
    })
    .filter((p) => Boolean(p.nameAr) && Boolean(p.slug));

  if (initialGlobal?.maintenanceMode === true) {
    return (
      <div className="min-h-screen bg-[#09090B] text-white flex flex-col items-center justify-center px-6 text-center">
        <div className="max-w-md space-y-5">
          <div className="text-2xl font-black tracking-[0.28em] uppercase">GIVORA</div>
          <div className="w-12 h-0.5 bg-[#D4AF37] mx-auto" />
          <h1 className="text-2xl sm:text-3xl font-extrabold">المتجر تحت الصيانة مؤقتاً</h1>
          <p className="text-sm text-neutral-400 leading-relaxed">
            بنجهّز لكم تحديثات ومنتجات جديدة مميزة — هنرجعلكم في أقرب وقت ممكن.
          </p>
          {(initialGlobal.whatsapp || initialGlobal.contactPhone) && (
            <p className="text-xs text-neutral-400 pt-2">
              للتواصل العاجل:{' '}
              <span className="font-mono font-bold text-white" dir="ltr">
                {initialGlobal.whatsapp || initialGlobal.contactPhone}
              </span>
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      <MarketingPixelScripts initialPixels={initialPixels} />
      <Suspense fallback={null}>
        <TrafficTracker />
        <AbandonedCartTracker />
      </Suspense>
      <AppSplashScreen />
      <AppAuthGate />
      <PushOptInBanner />
      <AnnouncementBar initialConfig={initialAnnouncement} />
      <StoreHeader />
      <main className="min-h-screen">
        {children}
      </main>
      <StoreFooter initialGlobal={initialGlobal} />
      <SocialProofToast
        initialEnabled={initialGlobal?.socialProofEnabled !== false}
        products={socialProofProducts}
      />
      <FloatingConcierge initialGlobal={initialGlobal} />
      <MobileBottomNav />
    </>
  );
}
