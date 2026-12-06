// ============================================================
// GIVORA — UNIFIED MARKETING PIXELS & DYNAMIC CATALOG CONFIG
// Supports Meta Pixel, TikTok Pixel, and Google Pixel (GA4 + Google Ads)
// with standardized e-commerce event tracking matched to live Product IDs.
// ============================================================

export interface PixelPlatformConfig {
  enabled: boolean;
  pixelId: string;
  customCode?: string;
  domainVerification?: string;
  catalogEnabled?: boolean;
}

export interface GooglePixelConfig extends PixelPlatformConfig {
  adsId?: string;
  purchaseConversionLabel?: string;
}

export interface CatalogFeedSettings {
  brandName: string;
  currency: string;
  defaultLocale: 'ar' | 'en';
  includeOutOfStock: boolean;
  googleProductCategory: string;
}

export interface MarketingPixelsConfig {
  meta: PixelPlatformConfig;
  tiktok: PixelPlatformConfig;
  google: GooglePixelConfig;
  catalogSettings: CatalogFeedSettings;
  updatedAt?: string;
}

export const DEFAULT_MARKETING_PIXELS_CONFIG: MarketingPixelsConfig = {
  meta: {
    enabled: false,
    pixelId: '',
    customCode: '',
    domainVerification: '',
    catalogEnabled: true,
  },
  tiktok: {
    enabled: false,
    pixelId: '',
    customCode: '',
    catalogEnabled: true,
  },
  google: {
    enabled: false,
    pixelId: '',
    adsId: '',
    purchaseConversionLabel: '',
    customCode: '',
    catalogEnabled: true,
  },
  catalogSettings: {
    brandName: 'GIVORA',
    currency: 'EGP',
    defaultLocale: 'ar',
    includeOutOfStock: false,
    googleProductCategory: 'Arts & Entertainment > Party & Celebration > Gift Giving',
  },
};

export function mergePixelsConfig(raw?: Partial<MarketingPixelsConfig> | null): MarketingPixelsConfig {
  if (!raw) return DEFAULT_MARKETING_PIXELS_CONFIG;
  return {
    meta: { ...DEFAULT_MARKETING_PIXELS_CONFIG.meta, ...(raw.meta || {}) },
    tiktok: { ...DEFAULT_MARKETING_PIXELS_CONFIG.tiktok, ...(raw.tiktok || {}) },
    google: { ...DEFAULT_MARKETING_PIXELS_CONFIG.google, ...(raw.google || {}) },
    catalogSettings: {
      ...DEFAULT_MARKETING_PIXELS_CONFIG.catalogSettings,
      ...(raw.catalogSettings || {}),
    },
    updatedAt: raw.updatedAt,
  };
}

export function extractMetaDomainVerificationCode(raw?: string | null): string {
  const s = (raw || '').trim();
  if (!s) return '';
  const match = s.match(/content\s*=\s*["']([^"']+)["']/i);
  if (match?.[1]) return match[1].trim();
  return s.replace(/^["']|["']$/g, '').trim();
}

/**
 * Automatically extracts Pixel / Tag IDs when an admin pastes the full vendor snippet
 * from Meta Events Manager, TikTok Ads Manager, or Google Tag / Analytics / Ads.
 */
export function extractPixelIdFromSnippet(
  platform: 'meta' | 'tiktok' | 'google',
  snippet: string
): { primaryId?: string; secondaryAdsId?: string } {
  const raw = (snippet || '').trim();
  if (!raw) return {};

  if (platform === 'meta') {
    const initMatch = raw.match(/fbq\(\s*['"]init['"]\s*,\s*['"](\d{8,20})['"]/i);
    if (initMatch?.[1]) return { primaryId: initMatch[1] };
    const imgMatch = raw.match(/facebook\.com\/tr\?id=(\d{8,20})/i);
    if (imgMatch?.[1]) return { primaryId: imgMatch[1] };
    const plainDigits = raw.match(/^\d{10,20}$/);
    if (plainDigits) return { primaryId: plainDigits[0] };
    return {};
  }

  if (platform === 'tiktok') {
    const loadMatch = raw.match(/ttq\.load\(\s*['"]([A-Z0-9]{10,32})['"]\s*\)/i);
    if (loadMatch?.[1]) return { primaryId: loadMatch[1].toUpperCase() };
    const sdkMatch = raw.match(/sdkid=([A-Z0-9]{10,32})/i);
    if (sdkMatch?.[1]) return { primaryId: sdkMatch[1].toUpperCase() };
    const plain = raw.match(/^[A-Z0-9]{10,32}$/i);
    if (plain) return { primaryId: plain[0].toUpperCase() };
    return {};
  }

  // Google (GA4 G-..., Google Ads AW-..., or GTM-...)
  const ga4Match = raw.match(/\b(G-[A-Z0-9]{6,20})\b/i);
  const adsMatch = raw.match(/\b(AW-\d{6,15})\b/i);
  const gtmMatch = raw.match(/\b(GTM-[A-Z0-9]{5,15})\b/i);

  return {
    primaryId: (ga4Match?.[1] || gtmMatch?.[1] || adsMatch?.[1] || '').toUpperCase() || undefined,
    secondaryAdsId:
      ga4Match?.[1] && adsMatch?.[1] ? adsMatch[1].toUpperCase() : undefined,
  };
}

// ============================================================
// CLIENT-SIDE UNIFIED E-COMMERCE EVENT TRACKING
// Fires simultaneously to Meta (fbq), TikTok (ttq), and Google (gtag)
// ============================================================

export interface PixelProductItem {
  id: string;
  name: string;
  price: number;
  quantity?: number;
  category?: string;
}

declare global {
  interface Window {
    fbq?: (...args: any[]) => void;
    ttq?: {
      page?: () => void;
      track?: (event: string, payload?: Record<string, any>, options?: Record<string, any>) => void;
      load?: (id: string) => void;
      identify?: (payload: Record<string, any>) => void;
    };
    gtag?: (...args: any[]) => void;
    __GIVORA_PIXELS__?: MarketingPixelsConfig;
  }
}

export function trackPixelPageView(): void {
  if (typeof window === 'undefined') return;
  try {
    if (typeof window.fbq === 'function') {
      window.fbq('track', 'PageView');
    }
    if (window.ttq && typeof window.ttq.page === 'function') {
      window.ttq.page();
    }
    if (typeof window.gtag === 'function') {
      window.gtag('event', 'page_view', {
        page_path: window.location.pathname + window.location.search,
        page_location: window.location.href,
      });
    }
  } catch {}
}

export function trackPixelViewContent(product: PixelProductItem): void {
  if (typeof window === 'undefined' || !product?.id) return;
  const value = Number(product.price) || 0;
  try {
    if (typeof window.fbq === 'function') {
      window.fbq('track', 'ViewContent', {
        content_ids: [product.id],
        content_name: product.name,
        content_type: 'product',
        content_category: product.category || '',
        value,
        currency: 'EGP',
      });
    }
    if (window.ttq && typeof window.ttq.track === 'function') {
      window.ttq.track('ViewContent', {
        contents: [
          {
            content_id: product.id,
            content_type: 'product',
            content_name: product.name,
            price: value,
            quantity: 1,
          },
        ],
        value,
        currency: 'EGP',
      });
    }
    if (typeof window.gtag === 'function') {
      window.gtag('event', 'view_item', {
        currency: 'EGP',
        value,
        items: [
          {
            item_id: product.id,
            item_name: product.name,
            item_category: product.category || '',
            price: value,
            quantity: 1,
          },
        ],
      });
    }
  } catch {}
}

export function trackPixelAddToCart(item: PixelProductItem): void {
  if (typeof window === 'undefined' || !item?.id) return;
  const qty = Math.max(1, Number(item.quantity) || 1);
  const unitPrice = Number(item.price) || 0;
  const value = unitPrice * qty;
  try {
    if (typeof window.fbq === 'function') {
      window.fbq('track', 'AddToCart', {
        content_ids: [item.id],
        content_name: item.name,
        content_type: 'product',
        contents: [{ id: item.id, quantity: qty, item_price: unitPrice }],
        value,
        currency: 'EGP',
      });
    }
    if (window.ttq && typeof window.ttq.track === 'function') {
      window.ttq.track('AddToCart', {
        contents: [
          {
            content_id: item.id,
            content_type: 'product',
            content_name: item.name,
            price: unitPrice,
            quantity: qty,
          },
        ],
        value,
        currency: 'EGP',
      });
    }
    if (typeof window.gtag === 'function') {
      window.gtag('event', 'add_to_cart', {
        currency: 'EGP',
        value,
        items: [
          {
            item_id: item.id,
            item_name: item.name,
            item_category: item.category || '',
            price: unitPrice,
            quantity: qty,
          },
        ],
      });
    }
  } catch {}
}

export function trackPixelInitiateCheckout(items: PixelProductItem[], totalValue: number): void {
  if (typeof window === 'undefined' || !items?.length) return;
  const value = Number(totalValue) || 0;
  const numItems = items.reduce((sum, i) => sum + Math.max(1, Number(i.quantity) || 1), 0);
  try {
    if (typeof window.fbq === 'function') {
      window.fbq('track', 'InitiateCheckout', {
        content_ids: items.map((i) => i.id),
        content_type: 'product',
        contents: items.map((i) => ({
          id: i.id,
          quantity: Math.max(1, Number(i.quantity) || 1),
          item_price: Number(i.price) || 0,
        })),
        num_items: numItems,
        value,
        currency: 'EGP',
      });
    }
    if (window.ttq && typeof window.ttq.track === 'function') {
      window.ttq.track('InitiateCheckout', {
        contents: items.map((i) => ({
          content_id: i.id,
          content_type: 'product',
          content_name: i.name,
          price: Number(i.price) || 0,
          quantity: Math.max(1, Number(i.quantity) || 1),
        })),
        value,
        currency: 'EGP',
      });
    }
    if (typeof window.gtag === 'function') {
      window.gtag('event', 'begin_checkout', {
        currency: 'EGP',
        value,
        items: items.map((i) => ({
          item_id: i.id,
          item_name: i.name,
          price: Number(i.price) || 0,
          quantity: Math.max(1, Number(i.quantity) || 1),
        })),
      });
    }
  } catch {}
}

export function trackPixelPurchase(input: {
  orderNumber: string;
  totalValue: number;
  shipping?: number;
  items: PixelProductItem[];
}): void {
  if (typeof window === 'undefined' || !input?.orderNumber) return;
  const value = Number(input.totalValue) || 0;
  const items = input.items || [];
  const numItems = items.reduce((sum, i) => sum + Math.max(1, Number(i.quantity) || 1), 0);

  try {
    if (typeof window.fbq === 'function') {
      window.fbq(
        'track',
        'Purchase',
        {
          content_ids: items.map((i) => i.id),
          content_type: 'product',
          contents: items.map((i) => ({
            id: i.id,
            quantity: Math.max(1, Number(i.quantity) || 1),
            item_price: Number(i.price) || 0,
          })),
          num_items: numItems,
          value,
          currency: 'EGP',
        },
        { eventID: input.orderNumber }
      );
    }

    if (window.ttq && typeof window.ttq.track === 'function') {
      window.ttq.track(
        'CompletePayment',
        {
          contents: items.map((i) => ({
            content_id: i.id,
            content_type: 'product',
            content_name: i.name,
            price: Number(i.price) || 0,
            quantity: Math.max(1, Number(i.quantity) || 1),
          })),
          value,
          currency: 'EGP',
        },
        { event_id: input.orderNumber }
      );
    }

    if (typeof window.gtag === 'function') {
      window.gtag('event', 'purchase', {
        transaction_id: input.orderNumber,
        value,
        shipping: Number(input.shipping) || 0,
        currency: 'EGP',
        items: items.map((i) => ({
          item_id: i.id,
          item_name: i.name,
          price: Number(i.price) || 0,
          quantity: Math.max(1, Number(i.quantity) || 1),
        })),
      });

      // Fire Google Ads specific conversion if AW-ID + conversion label are configured
      const cfg = window.__GIVORA_PIXELS__?.google;
      const adsId = (cfg?.adsId || (cfg?.pixelId?.startsWith('AW-') ? cfg.pixelId : '') || '').trim();
      const label = (cfg?.purchaseConversionLabel || '').trim();
      if (adsId && label) {
        window.gtag('event', 'conversion', {
          send_to: `${adsId}/${label}`,
          value,
          currency: 'EGP',
          transaction_id: input.orderNumber,
        });
      }
    }
  } catch {}
}
