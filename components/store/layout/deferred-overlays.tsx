'use client';
import dynamic from 'next/dynamic';
import type { SocialProofProductItem } from '@/components/store/marketing/social-proof-toast';
import type { StoreGlobalSettings } from '@/app/[locale]/(store)/layout';

const AppInstallPrompt = dynamic(
  () => import('@/components/store/pwa/app-install-prompt').then((m) => m.AppInstallPrompt),
  { ssr: false }
);
const AppUpdateModal = dynamic(
  () => import('@/components/store/pwa/app-update-modal').then((m) => m.AppUpdateModal),
  { ssr: false }
);
const CustomerAuthModal = dynamic(
  () => import('@/components/store/auth/auth-modal').then((m) => m.CustomerAuthModal),
  { ssr: false }
);
const ConsentBanner = dynamic(
  () => import('@/components/store/marketing/consent-banner').then((m) => m.ConsentBanner),
  { ssr: false }
);
const SocialProofToast = dynamic(
  () => import('@/components/store/marketing/social-proof-toast').then((m) => m.SocialProofToast),
  { ssr: false }
);
const FloatingConcierge = dynamic(
  () => import('@/components/store/layout/floating-concierge').then((m) => m.FloatingConcierge),
  { ssr: false }
);

export function RootDeferredOverlays({ locale }: { locale: 'ar' | 'en' }) {
  return (
    <>
      <AppUpdateModal />
      <CustomerAuthModal locale={locale} />
      <AppInstallPrompt />
    </>
  );
}

export function StoreDeferredOverlays({
  requireExplicitConsent,
  socialProofEnabled,
  socialProofProducts = [],
  initialGlobal,
}: {
  requireExplicitConsent: boolean;
  socialProofEnabled: boolean;
  socialProofProducts?: SocialProofProductItem[];
  initialGlobal?: StoreGlobalSettings | null;
}) {
  return (
    <>
      <ConsentBanner requireExplicitConsent={requireExplicitConsent} />
      <SocialProofToast initialEnabled={socialProofEnabled} products={socialProofProducts} />
      <FloatingConcierge initialGlobal={initialGlobal} />
    </>
  );
}
