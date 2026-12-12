// ============================================================
// GIVORA — CONSENT-AWARE TRACKING PREFERENCES MANAGER
// Integrates Google Consent Mode v2, Meta Pixel consent API,
// and TikTok Pixel consent API cleanly without blocking UX.
// ============================================================

export interface TrackingConsentState {
  necessary: true;
  analytics: boolean;
  marketing: boolean;
  decided: boolean;
  updatedAt: string;
}

const CONSENT_STORAGE_KEY = 'givora_tracking_consent_v1';
export const CONSENT_CHANGED_EVENT = 'givora-consent-changed';

export function getDefaultConsent(requireExplicitConsent = false): TrackingConsentState {
  return {
    necessary: true,
    analytics: !requireExplicitConsent,
    marketing: !requireExplicitConsent,
    decided: false,
    updatedAt: '',
  };
}

export function getStoredConsent(requireExplicitConsent = false): TrackingConsentState {
  if (typeof window === 'undefined') return getDefaultConsent(requireExplicitConsent);
  try {
    const raw = localStorage.getItem(CONSENT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (typeof parsed?.analytics === 'boolean' && typeof parsed?.marketing === 'boolean') {
        return {
          necessary: true,
          analytics: parsed.analytics,
          marketing: parsed.marketing,
          decided: Boolean(parsed.decided),
          updatedAt: String(parsed.updatedAt || ''),
        };
      }
    }
  } catch {}
  return getDefaultConsent(requireExplicitConsent);
}

export function hasMarketingConsent(): boolean {
  if (typeof window === 'undefined') return false;
  const requireExplicit = Boolean(window.__GIVORA_PIXELS__?.requireExplicitConsent);
  return getStoredConsent(requireExplicit).marketing;
}

export function hasAnalyticsConsent(): boolean {
  if (typeof window === 'undefined') return false;
  const requireExplicit = Boolean(window.__GIVORA_PIXELS__?.requireExplicitConsent);
  return getStoredConsent(requireExplicit).analytics;
}

export function syncConsentToVendors(consent: TrackingConsentState): void {
  if (typeof window === 'undefined') return;
  try {
    // 1. Google Consent Mode v2 update
    if (typeof window.gtag === 'function') {
      window.gtag('consent', 'update', {
        analytics_storage: consent.analytics ? 'granted' : 'denied',
        ad_storage: consent.marketing ? 'granted' : 'denied',
        ad_user_data: consent.marketing ? 'granted' : 'denied',
        ad_personalization: consent.marketing ? 'granted' : 'denied',
      });
    }

    // 2. Meta Pixel Consent API
    if (typeof window.fbq === 'function') {
      window.fbq('consent', consent.marketing ? 'grant' : 'revoke');
    }

    // 3. TikTok Pixel Consent API
    if (window.ttq) {
      const ttqAny = window.ttq as any;
      if (consent.marketing && typeof ttqAny.grantConsent === 'function') {
        ttqAny.grantConsent();
      } else if (!consent.marketing && typeof ttqAny.revokeConsent === 'function') {
        ttqAny.revokeConsent();
      }
    }
  } catch {}
}

export function saveTrackingConsent(input: { analytics: boolean; marketing: boolean }): TrackingConsentState {
  const next: TrackingConsentState = {
    necessary: true,
    analytics: Boolean(input.analytics),
    marketing: Boolean(input.marketing),
    decided: true,
    updatedAt: new Date().toISOString(),
  };

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(next));
    } catch {}
    syncConsentToVendors(next);
    window.dispatchEvent(new CustomEvent(CONSENT_CHANGED_EVENT, { detail: next }));
  }

  return next;
}
