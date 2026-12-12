'use client';
import { useEffect, useRef } from 'react';
import Script from 'next/script';
import { usePathname } from 'next/navigation';
import {
  mergePixelsConfig,
  trackPixelPageView,
  type MarketingPixelsConfig,
} from '@/lib/marketing/pixels';
import { captureAttribution } from '@/lib/marketing/attribution';
import { getStoredConsent, syncConsentToVendors } from '@/lib/marketing/consent';

interface MarketingPixelScriptsProps {
  initialPixels?: Partial<MarketingPixelsConfig> | null;
}

/**
 * Injects Meta Pixel, TikTok Pixel, Google Tag (GA4 + Google Ads + Consent Mode v2),
 * and optional Google Tag Manager (GTM) cleanly into the Storefront (never runs on /admin)
 * with SPA route-change PageView tracking and first-touch attribution capture.
 */
export function MarketingPixelScripts({ initialPixels }: MarketingPixelScriptsProps) {
  const pathname = usePathname();
  const isFirstRenderRef = useRef(true);
  const config = mergePixelsConfig(initialPixels);

  const metaEnabled = Boolean(config.meta.enabled && config.meta.pixelId?.trim());
  const metaId = (config.meta.pixelId || '').trim();
  const metaDomainVerification = (config.meta.domainVerification || '').trim();

  const tiktokEnabled = Boolean(config.tiktok.enabled && config.tiktok.pixelId?.trim());
  const tiktokId = (config.tiktok.pixelId || '').trim();

  const gtmId = (config.google.gtmId || process.env.NEXT_PUBLIC_GTM_ID || '').trim();
  const googlePrimaryId = (config.google.pixelId || config.google.adsId || '').trim();
  const googleAdsId = (config.google.adsId || '').trim();
  const googleEnabled = Boolean(config.google.enabled && googlePrimaryId);
  const gtmEnabled = Boolean(config.google.enabled && gtmId && /^GTM-[A-Z0-9]+$/i.test(gtmId));

  const requireExplicitConsent = Boolean(config.requireExplicitConsent);
  const defaultConsentState = requireExplicitConsent ? 'denied' : 'granted';

  // Expose active config on window for Google Ads conversion labels & consent mode
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.__GIVORA_PIXELS__ = config;
    }
  }, [config]);

  // Capture UTMs + Click IDs (fbclid, gclid, ttclid, _fbp, _fbc, _ttp) on every navigation
  useEffect(() => {
    captureAttribution();
    const consent = getStoredConsent(requireExplicitConsent);
    syncConsentToVendors(consent);
  }, [pathname, requireExplicitConsent]);

  // Inject Meta Domain Verification <meta> tag cleanly into <head> when configured
  useEffect(() => {
    if (!metaDomainVerification || typeof document === 'undefined') return;
    let tag = document.querySelector<HTMLMetaElement>('meta[name="facebook-domain-verification"]');
    if (!tag) {
      tag = document.createElement('meta');
      tag.name = 'facebook-domain-verification';
      document.head.appendChild(tag);
    }
    tag.content = metaDomainVerification;
  }, [metaDomainVerification]);

  // Track SPA client-side route transitions as PageView across all active pixels
  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    if (!metaEnabled && !tiktokEnabled && !googleEnabled && !gtmEnabled) return;
    trackPixelPageView();
  }, [pathname, metaEnabled, tiktokEnabled, googleEnabled, gtmEnabled]);

  return (
    <>
      {/* 1. META PIXEL (Facebook & Instagram) — consent-aware */}
      {metaEnabled && (
        <>
          <Script id="givora-meta-pixel" strategy="afterInteractive">
            {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');${
              requireExplicitConsent ? `fbq('consent','revoke');` : ''
            }fbq('init',${JSON.stringify(metaId)});fbq('track','PageView');`}
          </Script>
          <noscript>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              height="1"
              width="1"
              style={{ display: 'none' }}
              src={`https://www.facebook.com/tr?id=${encodeURIComponent(metaId)}&ev=PageView&noscript=1`}
              alt=""
            />
          </noscript>
        </>
      )}

      {/* 2. TIKTOK PIXEL — consent-aware */}
      {tiktokEnabled && (
        <Script id="givora-tiktok-pixel" strategy="afterInteractive">
          {`!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie","holdConsent","revokeConsent","grantConsent"];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e};ttq.load=function(e,n){var r="https://analytics.tiktok.com/i18n/pixel/events.js",o=n&&n.partner;ttq._i=ttq._i||{};ttq._i[e]=[];ttq._i[e]._u=r;ttq._t=ttq._t||{};ttq._t[e]=+new Date;ttq._o=ttq._o||{};ttq._o[e]=n||{};n=document.createElement("script");n.type="text/javascript";n.async=!0;n.src=r+"?sdkid="+e+"&lib="+t;e=document.getElementsByTagName("script")[0];e.parentNode.insertBefore(n,e)};${
            requireExplicitConsent ? `ttq.holdConsent();` : ''
          }ttq.load(${JSON.stringify(tiktokId)});ttq.page();}(window,document,'ttq');`}
        </Script>
      )}

      {/* 3. GOOGLE TAG (GA4 + Google Ads + Consent Mode v2 + Enhanced Conversions) */}
      {googleEnabled && (
        <>
          <Script
            id="givora-google-tag-src"
            src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(googlePrimaryId)}`}
            strategy="afterInteractive"
          />
          <Script id="givora-google-tag-init" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag('consent','default',{analytics_storage:${JSON.stringify(defaultConsentState)},ad_storage:${JSON.stringify(defaultConsentState)},ad_user_data:${JSON.stringify(defaultConsentState)},ad_personalization:${JSON.stringify(defaultConsentState)},wait_for_update:500});gtag('js',new Date());gtag('config',${JSON.stringify(googlePrimaryId)},{send_page_view:true,currency:'EGP'});${
              googleAdsId && googleAdsId !== googlePrimaryId
                ? `gtag('config',${JSON.stringify(googleAdsId)},{allow_enhanced_conversions:true});`
                : googlePrimaryId.startsWith('AW-')
                ? `gtag('config',${JSON.stringify(googlePrimaryId)},{allow_enhanced_conversions:true});`
                : ''
            }`}
          </Script>
        </>
      )}

      {/* 4. OPTIONAL GOOGLE TAG MANAGER (GTM) — only loaded when GTM-ID is explicitly configured */}
      {gtmEnabled && (
        <Script id="givora-gtm-init" strategy="afterInteractive">
          {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer',${JSON.stringify(gtmId)});`}
        </Script>
      )}
    </>
  );
}
