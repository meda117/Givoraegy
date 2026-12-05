'use client';
import { useEffect, useRef } from 'react';
import Script from 'next/script';
import { usePathname } from 'next/navigation';
import {
  mergePixelsConfig,
  trackPixelPageView,
  type MarketingPixelsConfig,
} from '@/lib/marketing/pixels';

interface MarketingPixelScriptsProps {
  initialPixels?: Partial<MarketingPixelsConfig> | null;
}

/**
 * Injects Meta Pixel, TikTok Pixel, and Google Tag (GA4 + Google Ads) cleanly
 * into the Storefront (never runs on /admin) with SPA route-change PageView tracking.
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

  const googlePrimaryId = (config.google.pixelId || config.google.adsId || '').trim();
  const googleAdsId = (config.google.adsId || '').trim();
  const googleEnabled = Boolean(config.google.enabled && googlePrimaryId);

  // Expose active config on window for Google Ads purchase conversion labels
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.__GIVORA_PIXELS__ = config;
    }
  }, [config]);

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
    if (!metaEnabled && !tiktokEnabled && !googleEnabled) return;
    trackPixelPageView();
  }, [pathname, metaEnabled, tiktokEnabled, googleEnabled]);

  return (
    <>
      {/* 1. META PIXEL (Facebook & Instagram) */}
      {metaEnabled && (
        <>
          <Script id="givora-meta-pixel" strategy="afterInteractive">
            {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init',${JSON.stringify(metaId)});fbq('track','PageView');`}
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

      {/* 2. TIKTOK PIXEL */}
      {tiktokEnabled && (
        <Script id="givora-tiktok-pixel" strategy="afterInteractive">
          {`!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie","holdConsent","revokeConsent","grantConsent"];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e};ttq.load=function(e,n){var r="https://analytics.tiktok.com/i18n/pixel/events.js",o=n&&n.partner;ttq._i=ttq._i||{};ttq._i[e]=[];ttq._i[e]._u=r;ttq._t=ttq._t||{};ttq._t[e]=+new Date;ttq._o=ttq._o||{};ttq._o[e]=n||{};n=document.createElement("script");n.type="text/javascript";n.async=!0;n.src=r+"?sdkid="+e+"&lib="+t;e=document.getElementsByTagName("script")[0];e.parentNode.insertBefore(n,e)};ttq.load(${JSON.stringify(tiktokId)});ttq.page();}(window,document,'ttq');`}
        </Script>
      )}

      {/* 3. GOOGLE TAG (GA4 + Google Ads) */}
      {googleEnabled && (
        <>
          <Script
            id="givora-google-tag-src"
            src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(googlePrimaryId)}`}
            strategy="afterInteractive"
          />
          <Script id="givora-google-tag-init" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag('js',new Date());gtag('config',${JSON.stringify(googlePrimaryId)});${
              googleAdsId && googleAdsId !== googlePrimaryId
                ? `gtag('config',${JSON.stringify(googleAdsId)});`
                : ''
            }`}
          </Script>
        </>
      )}
    </>
  );
}
