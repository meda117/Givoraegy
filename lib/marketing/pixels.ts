// ============================================================
// GIVORA — UNIFIED E-COMMERCE TRACKING SERVICE
// Centralized browser + server-mirrored tracking across:
//   • Meta Pixel + Conversions API (shared event_id deduplication)
//   • TikTok Pixel + Events API 2.0 (shared event_id deduplication)
//   • Google Analytics 4 + Google Tag Manager (unified dataLayer)
//   • Google Ads Conversions + Enhanced Conversions
// Currency: EGP | Consent-aware | Zero duplicate purchases
// ============================================================

import { getAttributionSnapshot, type AttributionSnapshot } from './attribution';
import { hasAnalyticsConsent, hasMarketingConsent } from './consent';

export interface PixelPlatformConfig {
  enabled: boolean;
  pixelId: string;
  customCode?: string;
  domainVerification?: string;
  catalogEnabled?: boolean;
}

export interface GooglePixelConfig extends PixelPlatformConfig {
  gtmId?: string;
  adsId?: string;
  purchaseConversionLabel?: string;
  addToCartConversionLabel?: string;
  beginCheckoutConversionLabel?: string;
  leadConversionLabel?: string;
  contactConversionLabel?: string;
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
  requireExplicitConsent?: boolean;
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
    gtmId: '',
    adsId: '',
    purchaseConversionLabel: '',
    addToCartConversionLabel: '',
    beginCheckoutConversionLabel: '',
    leadConversionLabel: '',
    contactConversionLabel: '',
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
  requireExplicitConsent: false,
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
    requireExplicitConsent: Boolean(raw.requireExplicitConsent),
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
 * from Meta Events Manager, TikTok Ads Manager, or Google Tag / Analytics / GTM / Ads.
 */
export function extractPixelIdFromSnippet(
  platform: 'meta' | 'tiktok' | 'google',
  snippet: string
): { primaryId?: string; secondaryAdsId?: string; gtmId?: string } {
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
    primaryId: (ga4Match?.[1] || adsMatch?.[1] || '').toUpperCase() || undefined,
    secondaryAdsId:
      ga4Match?.[1] && adsMatch?.[1] ? adsMatch[1].toUpperCase() : undefined,
    gtmId: gtmMatch?.[1] ? gtmMatch[1].toUpperCase() : undefined,
  };
}

// ============================================================
// UNIFIED DATA LAYER & EVENT TYPES
// ============================================================

export interface PixelProductItem {
  id: string;
  name: string;
  price: number;
  quantity?: number;
  category?: string;
  variant?: string;
  brand?: string;
  index?: number;
}

export interface TrackingCustomerContext {
  email?: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
  city?: string;
  externalId?: string;
}

export type ServerMirrorEventName =
  | 'PageView'
  | 'ViewContent'
  | 'Search'
  | 'AddToCart'
  | 'InitiateCheckout'
  | 'AddPaymentInfo'
  | 'Purchase'
  | 'Lead'
  | 'CompleteRegistration'
  | 'Contact';

declare global {
  interface Window {
    fbq?: (...args: any[]) => void;
    ttq?: {
      page?: (payload?: Record<string, any>, options?: Record<string, any>) => void;
      track?: (event: string, payload?: Record<string, any>, options?: Record<string, any>) => void;
      load?: (id: string) => void;
      identify?: (payload: Record<string, any>) => void;
      grantConsent?: () => void;
      revokeConsent?: () => void;
    };
    gtag?: (...args: any[]) => void;
    dataLayer?: Array<Record<string, any>>;
    __GIVORA_PIXELS__?: MarketingPixelsConfig;
  }
}

const FIRED_PURCHASES_KEY = 'givora_fired_purchases_v1';

/**
 * Generates a collision-resistant event ID shared between browser pixels and
 * server-side CAPI / TikTok Events API 2.0 for 100% accurate deduplication.
 */
export function generateTrackingEventId(prefix = 'evt'): string {
  const cleanPrefix = prefix.replace(/[^a-z0-9_-]/gi, '').slice(0, 20) || 'evt';
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${cleanPrefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `${cleanPrefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Deterministic Purchase event_id derived strictly from orderNumber so
 * browser + server share the exact same ID and page refreshes never re-fire.
 */
export function getPurchaseEventId(orderNumber: string): string {
  return `purchase_${String(orderNumber || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '')}`;
}

function hasPurchaseAlreadyFired(orderNumber: string): boolean {
  if (typeof window === 'undefined' || !orderNumber) return false;
  try {
    const raw = localStorage.getItem(FIRED_PURCHASES_KEY);
    const list: string[] = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) && list.includes(orderNumber);
  } catch {
    return false;
  }
}

function markPurchaseFired(orderNumber: string): void {
  if (typeof window === 'undefined' || !orderNumber) return;
  try {
    const raw = localStorage.getItem(FIRED_PURCHASES_KEY);
    const prev: string[] = raw ? JSON.parse(raw) : [];
    const next = [orderNumber, ...prev.filter((x) => x !== orderNumber)].slice(0, 50);
    localStorage.setItem(FIRED_PURCHASES_KEY, JSON.stringify(next));
  } catch {}
}

/**
 * Pushes a standardized GA4 / GTM ecommerce event to window.dataLayer,
 * resetting `ecommerce: null` first per Google's official GTM specification.
 */
function pushDataLayerEvent(eventName: string, ecommerce?: Record<string, any>, extra?: Record<string, any>): void {
  if (typeof window === 'undefined') return;
  try {
    window.dataLayer = window.dataLayer || [];
    if (ecommerce) {
      window.dataLayer.push({ ecommerce: null });
    }
    window.dataLayer.push({
      event: eventName,
      ...(ecommerce ? { ecommerce } : {}),
      ...(extra || {}),
    });
  } catch {}
}

function toGa4Items(items: PixelProductItem[]) {
  return (items || []).map((i, idx) => ({
    item_id: i.id,
    item_name: i.name,
    item_brand: i.brand || 'GIVORA',
    ...(i.category ? { item_category: i.category } : {}),
    ...(i.variant ? { item_variant: i.variant } : {}),
    price: Number(i.price) || 0,
    quantity: Math.max(1, Number(i.quantity) || 1),
    index: i.index !== undefined ? i.index : idx,
    currency: 'EGP',
  }));
}

function toMetaContents(items: PixelProductItem[]) {
  return (items || []).map((i) => ({
    id: i.id,
    quantity: Math.max(1, Number(i.quantity) || 1),
    item_price: Number(i.price) || 0,
  }));
}

function toTikTokContents(items: PixelProductItem[]) {
  return (items || []).map((i) => ({
    content_id: i.id,
    content_type: 'product',
    content_name: i.name,
    ...(i.category ? { content_category: i.category } : {}),
    brand: i.brand || 'GIVORA',
    price: Number(i.price) || 0,
    quantity: Math.max(1, Number(i.quantity) || 1),
  }));
}

/**
 * Sends a non-blocking server-side mirror event to `/api/tracking/events`
 * for Meta Conversions API & TikTok Events API 2.0 using the exact same `eventId`.
 */
function mirrorEventToServer(payload: {
  eventName: ServerMirrorEventName;
  eventId: string;
  value?: number;
  currency?: string;
  items?: PixelProductItem[];
  orderId?: string;
  searchString?: string;
  contentCategory?: string;
  customer?: TrackingCustomerContext;
}): void {
  if (typeof window === 'undefined') return;
  if (!hasMarketingConsent()) return;
  if (window.location.pathname.includes('/admin')) return;

  try {
    const attribution: AttributionSnapshot = getAttributionSnapshot();
    const body = JSON.stringify({
      eventName: payload.eventName,
      eventId: payload.eventId,
      eventSourceUrl: window.location.href,
      currency: payload.currency || 'EGP',
      ...(payload.value !== undefined ? { value: Number(payload.value) || 0 } : {}),
      ...(payload.items?.length ? { items: payload.items.slice(0, 50) } : {}),
      ...(payload.orderId ? { orderId: payload.orderId } : {}),
      ...(payload.searchString ? { searchString: payload.searchString.slice(0, 200) } : {}),
      ...(payload.contentCategory ? { contentCategory: payload.contentCategory.slice(0, 120) } : {}),
      ...(payload.customer ? { customer: payload.customer } : {}),
      attribution,
    });

    fetch('/api/tracking/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {}
}

function fireGoogleAdsConversion(
  labelKey:
    | 'purchaseConversionLabel'
    | 'addToCartConversionLabel'
    | 'beginCheckoutConversionLabel'
    | 'leadConversionLabel'
    | 'contactConversionLabel',
  params: { value?: number; transactionId?: string }
): void {
  if (typeof window === 'undefined' || typeof window.gtag !== 'function') return;
  if (!hasMarketingConsent()) return;
  try {
    const cfg = window.__GIVORA_PIXELS__?.google;
    const adsId = (cfg?.adsId || (cfg?.pixelId?.startsWith('AW-') ? cfg.pixelId : '') || '').trim();
    const label = (cfg?.[labelKey] || '').trim();
    if (!adsId || !label) return;
    window.gtag('event', 'conversion', {
      send_to: `${adsId}/${label}`,
      currency: 'EGP',
      ...(params.value !== undefined ? { value: Number(params.value) || 0 } : {}),
      ...(params.transactionId ? { transaction_id: params.transactionId } : {}),
    });
  } catch {}
}

/**
 * Sets permitted Enhanced Conversions user data on gtag when marketing consent is granted.
 */
export function setGoogleEnhancedUserData(customer?: TrackingCustomerContext): void {
  if (typeof window === 'undefined' || typeof window.gtag !== 'function' || !customer) return;
  if (!hasMarketingConsent()) return;
  try {
    const email = (customer.email || '').trim().toLowerCase();
    const digits = (customer.phone || '').replace(/\D/g, '');
    const e164Phone = digits
      ? digits.startsWith('20')
        ? `+${digits}`
        : digits.startsWith('0')
        ? `+2${digits}`
        : `+20${digits}`
      : '';
    const userData: Record<string, any> = {};
    if (email && email.includes('@')) userData.email = email;
    if (e164Phone.length >= 12) userData.phone_number = e164Phone;
    if (customer.firstName || customer.lastName || customer.city) {
      userData.address = {
        ...(customer.firstName ? { first_name: customer.firstName.trim() } : {}),
        ...(customer.lastName ? { last_name: customer.lastName.trim() } : {}),
        ...(customer.city ? { city: customer.city.trim() } : {}),
        country: 'EG',
      };
    }
    if (Object.keys(userData).length > 0) {
      window.gtag('set', 'user_data', userData);
    }
  } catch {}
}

// ============================================================
// PUBLIC STANDARD EVENT TRACKERS
// ============================================================

export function trackPixelPageView(): void {
  if (typeof window === 'undefined') return;
  if (window.location.pathname.includes('/admin')) return;
  const eventId = generateTrackingEventId('pv');
  const allowMkt = hasMarketingConsent();
  const allowAna = hasAnalyticsConsent();

  try {
    if (allowMkt && typeof window.fbq === 'function') {
      window.fbq('track', 'PageView', {}, { eventID: eventId });
    }
    if (allowMkt && window.ttq && typeof window.ttq.page === 'function') {
      window.ttq.page();
    }
    if (allowAna && typeof window.gtag === 'function') {
      window.gtag('event', 'page_view', {
        page_path: window.location.pathname + window.location.search,
        page_location: window.location.href,
        page_title: document.title,
      });
    }
    if (allowAna) {
      pushDataLayerEvent('givora_page_view', undefined, {
        event_id: eventId,
        page_path: window.location.pathname + window.location.search,
        page_location: window.location.href,
      });
    }
  } catch {}
}

export function trackPixelViewItemList(listName: string, items: PixelProductItem[]): void {
  if (typeof window === 'undefined' || !items?.length) return;
  if (!hasAnalyticsConsent()) return;
  const gaItems = toGa4Items(items.slice(0, 24));
  try {
    if (typeof window.gtag === 'function') {
      window.gtag('event', 'view_item_list', {
        item_list_name: listName,
        items: gaItems,
      });
    }
    pushDataLayerEvent('view_item_list', {
      item_list_name: listName,
      items: gaItems,
    });
  } catch {}
}

export function trackPixelSelectItem(listName: string, item: PixelProductItem, index = 0): void {
  if (typeof window === 'undefined' || !item?.id) return;
  if (!hasAnalyticsConsent()) return;
  const gaItems = toGa4Items([{ ...item, index }]);
  try {
    if (typeof window.gtag === 'function') {
      window.gtag('event', 'select_item', {
        item_list_name: listName,
        items: gaItems,
      });
    }
    pushDataLayerEvent('select_item', {
      item_list_name: listName,
      items: gaItems,
    });
  } catch {}
}

export function trackPixelViewContent(product: PixelProductItem): void {
  if (typeof window === 'undefined' || !product?.id) return;
  const value = Number(product.price) || 0;
  const eventId = generateTrackingEventId('vc');
  const allowMkt = hasMarketingConsent();
  const allowAna = hasAnalyticsConsent();

  try {
    if (allowMkt && typeof window.fbq === 'function') {
      window.fbq(
        'track',
        'ViewContent',
        {
          content_ids: [product.id],
          content_name: product.name,
          content_type: 'product',
          content_category: product.category || '',
          contents: [{ id: product.id, quantity: 1, item_price: value }],
          value,
          currency: 'EGP',
        },
        { eventID: eventId }
      );
    }
    if (allowMkt && window.ttq && typeof window.ttq.track === 'function') {
      window.ttq.track(
        'ViewContent',
        {
          contents: toTikTokContents([{ ...product, quantity: 1 }]),
          value,
          currency: 'EGP',
        },
        { event_id: eventId }
      );
    }
    const gaItems = toGa4Items([{ ...product, quantity: 1 }]);
    if (allowAna && typeof window.gtag === 'function') {
      window.gtag('event', 'view_item', {
        currency: 'EGP',
        value,
        items: gaItems,
      });
    }
    if (allowAna) {
      pushDataLayerEvent('view_item', { currency: 'EGP', value, items: gaItems }, { event_id: eventId });
    }
    mirrorEventToServer({
      eventName: 'ViewContent',
      eventId,
      value,
      items: [{ ...product, quantity: 1 }],
      contentCategory: product.category,
    });
  } catch {}
}

export function trackPixelSearch(searchTerm: string, resultsCount?: number): void {
  const term = (searchTerm || '').trim();
  if (typeof window === 'undefined' || term.length < 2) return;
  const eventId = generateTrackingEventId('srch');
  const allowMkt = hasMarketingConsent();
  const allowAna = hasAnalyticsConsent();

  try {
    if (allowMkt && typeof window.fbq === 'function') {
      window.fbq(
        'track',
        'Search',
        {
          search_string: term,
          content_type: 'product',
        },
        { eventID: eventId }
      );
    }
    if (allowMkt && window.ttq && typeof window.ttq.track === 'function') {
      window.ttq.track(
        'Search',
        {
          query: term,
          search_string: term,
        },
        { event_id: eventId }
      );
    }
    if (allowAna && typeof window.gtag === 'function') {
      window.gtag('event', 'search', {
        search_term: term,
        ...(resultsCount !== undefined ? { results_count: resultsCount } : {}),
      });
    }
    if (allowAna) {
      pushDataLayerEvent('search', undefined, {
        event_id: eventId,
        search_term: term,
        ...(resultsCount !== undefined ? { results_count: resultsCount } : {}),
      });
    }
    mirrorEventToServer({
      eventName: 'Search',
      eventId,
      searchString: term,
    });
  } catch {}
}

export function trackPixelAddToCart(item: PixelProductItem): void {
  if (typeof window === 'undefined' || !item?.id) return;
  const qty = Math.max(1, Number(item.quantity) || 1);
  const unitPrice = Number(item.price) || 0;
  const value = unitPrice * qty;
  const eventId = generateTrackingEventId('atc');
  const allowMkt = hasMarketingConsent();
  const allowAna = hasAnalyticsConsent();

  try {
    if (allowMkt && typeof window.fbq === 'function') {
      window.fbq(
        'track',
        'AddToCart',
        {
          content_ids: [item.id],
          content_name: item.name,
          content_type: 'product',
          content_category: item.category || '',
          contents: [{ id: item.id, quantity: qty, item_price: unitPrice }],
          value,
          currency: 'EGP',
        },
        { eventID: eventId }
      );
    }
    if (allowMkt && window.ttq && typeof window.ttq.track === 'function') {
      window.ttq.track(
        'AddToCart',
        {
          contents: toTikTokContents([{ ...item, price: unitPrice, quantity: qty }]),
          value,
          currency: 'EGP',
        },
        { event_id: eventId }
      );
    }
    const gaItems = toGa4Items([{ ...item, price: unitPrice, quantity: qty }]);
    if (allowAna && typeof window.gtag === 'function') {
      window.gtag('event', 'add_to_cart', {
        currency: 'EGP',
        value,
        items: gaItems,
      });
    }
    if (allowAna) {
      pushDataLayerEvent('add_to_cart', { currency: 'EGP', value, items: gaItems }, { event_id: eventId });
    }
    fireGoogleAdsConversion('addToCartConversionLabel', { value });
    mirrorEventToServer({
      eventName: 'AddToCart',
      eventId,
      value,
      items: [{ ...item, price: unitPrice, quantity: qty }],
      contentCategory: item.category,
    });
  } catch {}
}

export function trackPixelRemoveFromCart(item: PixelProductItem): void {
  if (typeof window === 'undefined' || !item?.id) return;
  if (!hasAnalyticsConsent()) return;
  const qty = Math.max(1, Number(item.quantity) || 1);
  const unitPrice = Number(item.price) || 0;
  const value = unitPrice * qty;
  const gaItems = toGa4Items([{ ...item, price: unitPrice, quantity: qty }]);
  try {
    if (typeof window.gtag === 'function') {
      window.gtag('event', 'remove_from_cart', {
        currency: 'EGP',
        value,
        items: gaItems,
      });
    }
    pushDataLayerEvent('remove_from_cart', { currency: 'EGP', value, items: gaItems });
  } catch {}
}

export function trackPixelViewCart(items: PixelProductItem[], totalValue: number): void {
  if (typeof window === 'undefined' || !items?.length) return;
  if (!hasAnalyticsConsent()) return;
  const value = Number(totalValue) || 0;
  const gaItems = toGa4Items(items);
  try {
    if (typeof window.gtag === 'function') {
      window.gtag('event', 'view_cart', {
        currency: 'EGP',
        value,
        items: gaItems,
      });
    }
    pushDataLayerEvent('view_cart', { currency: 'EGP', value, items: gaItems });
  } catch {}
}

export function trackPixelInitiateCheckout(
  items: PixelProductItem[],
  totalValue: number,
  coupon?: string
): void {
  if (typeof window === 'undefined' || !items?.length) return;
  const value = Number(totalValue) || 0;
  const numItems = items.reduce((sum, i) => sum + Math.max(1, Number(i.quantity) || 1), 0);
  const eventId = generateTrackingEventId('ic');
  const allowMkt = hasMarketingConsent();
  const allowAna = hasAnalyticsConsent();

  try {
    if (allowMkt && typeof window.fbq === 'function') {
      window.fbq(
        'track',
        'InitiateCheckout',
        {
          content_ids: items.map((i) => i.id),
          content_type: 'product',
          contents: toMetaContents(items),
          num_items: numItems,
          value,
          currency: 'EGP',
        },
        { eventID: eventId }
      );
    }
    if (allowMkt && window.ttq && typeof window.ttq.track === 'function') {
      window.ttq.track(
        'InitiateCheckout',
        {
          contents: toTikTokContents(items),
          value,
          currency: 'EGP',
        },
        { event_id: eventId }
      );
    }
    const gaItems = toGa4Items(items);
    if (allowAna && typeof window.gtag === 'function') {
      window.gtag('event', 'begin_checkout', {
        currency: 'EGP',
        value,
        ...(coupon ? { coupon } : {}),
        items: gaItems,
      });
    }
    if (allowAna) {
      pushDataLayerEvent(
        'begin_checkout',
        { currency: 'EGP', value, ...(coupon ? { coupon } : {}), items: gaItems },
        { event_id: eventId }
      );
    }
    fireGoogleAdsConversion('beginCheckoutConversionLabel', { value });
    mirrorEventToServer({
      eventName: 'InitiateCheckout',
      eventId,
      value,
      items,
    });
  } catch {}
}

export function trackPixelAddShippingInfo(
  items: PixelProductItem[],
  totalValue: number,
  shippingTier: string,
  coupon?: string
): void {
  if (typeof window === 'undefined' || !items?.length) return;
  if (!hasAnalyticsConsent()) return;
  const value = Number(totalValue) || 0;
  const gaItems = toGa4Items(items);
  try {
    if (typeof window.gtag === 'function') {
      window.gtag('event', 'add_shipping_info', {
        currency: 'EGP',
        value,
        shipping_tier: shippingTier,
        ...(coupon ? { coupon } : {}),
        items: gaItems,
      });
    }
    pushDataLayerEvent('add_shipping_info', {
      currency: 'EGP',
      value,
      shipping_tier: shippingTier,
      ...(coupon ? { coupon } : {}),
      items: gaItems,
    });
  } catch {}
}

export function trackPixelAddPaymentInfo(
  items: PixelProductItem[],
  totalValue: number,
  paymentType: string,
  coupon?: string
): void {
  if (typeof window === 'undefined' || !items?.length) return;
  const value = Number(totalValue) || 0;
  const eventId = generateTrackingEventId('api');
  const allowMkt = hasMarketingConsent();
  const allowAna = hasAnalyticsConsent();

  try {
    if (allowMkt && typeof window.fbq === 'function') {
      window.fbq(
        'track',
        'AddPaymentInfo',
        {
          content_ids: items.map((i) => i.id),
          content_type: 'product',
          contents: toMetaContents(items),
          value,
          currency: 'EGP',
        },
        { eventID: eventId }
      );
    }
    if (allowMkt && window.ttq && typeof window.ttq.track === 'function') {
      window.ttq.track(
        'AddPaymentInfo',
        {
          contents: toTikTokContents(items),
          value,
          currency: 'EGP',
        },
        { event_id: eventId }
      );
    }
    const gaItems = toGa4Items(items);
    if (allowAna && typeof window.gtag === 'function') {
      window.gtag('event', 'add_payment_info', {
        currency: 'EGP',
        value,
        payment_type: paymentType,
        ...(coupon ? { coupon } : {}),
        items: gaItems,
      });
    }
    if (allowAna) {
      pushDataLayerEvent(
        'add_payment_info',
        { currency: 'EGP', value, payment_type: paymentType, ...(coupon ? { coupon } : {}), items: gaItems },
        { event_id: eventId }
      );
    }
    mirrorEventToServer({
      eventName: 'AddPaymentInfo',
      eventId,
      value,
      items,
    });
  } catch {}
}

export function trackPixelPurchase(input: {
  orderNumber: string;
  eventId?: string;
  totalValue: number;
  shipping?: number;
  tax?: number;
  coupon?: string;
  items: PixelProductItem[];
  customer?: TrackingCustomerContext;
  skipServerMirror?: boolean;
}): void {
  if (typeof window === 'undefined' || !input?.orderNumber) return;

  // STRICT DUPLICATE PURCHASE PREVENTION: never re-fire for the same order on refresh/revisit
  if (hasPurchaseAlreadyFired(input.orderNumber)) return;
  markPurchaseFired(input.orderNumber);

  const value = Number(input.totalValue) || 0;
  const shipping = Number(input.shipping) || 0;
  const tax = Number(input.tax) || 0;
  const items = input.items || [];
  const numItems = items.reduce((sum, i) => sum + Math.max(1, Number(i.quantity) || 1), 0);
  const eventId = input.eventId || getPurchaseEventId(input.orderNumber);
  const allowMkt = hasMarketingConsent();
  const allowAna = hasAnalyticsConsent();

  try {
    if (input.customer) {
      setGoogleEnhancedUserData(input.customer);
    }

    if (allowMkt && typeof window.fbq === 'function') {
      window.fbq(
        'track',
        'Purchase',
        {
          content_ids: items.map((i) => i.id),
          content_type: 'product',
          contents: toMetaContents(items),
          num_items: numItems,
          order_id: input.orderNumber,
          value,
          currency: 'EGP',
        },
        { eventID: eventId }
      );
    }

    if (allowMkt && window.ttq && typeof window.ttq.track === 'function') {
      window.ttq.track(
        'CompletePayment',
        {
          contents: toTikTokContents(items),
          order_id: input.orderNumber,
          value,
          currency: 'EGP',
        },
        { event_id: eventId }
      );
    }

    const gaItems = toGa4Items(items);
    if (allowAna && typeof window.gtag === 'function') {
      window.gtag('event', 'purchase', {
        transaction_id: input.orderNumber,
        value,
        tax,
        shipping,
        currency: 'EGP',
        ...(input.coupon ? { coupon: input.coupon } : {}),
        items: gaItems,
      });
    }

    if (allowAna) {
      pushDataLayerEvent(
        'purchase',
        {
          transaction_id: input.orderNumber,
          value,
          tax,
          shipping,
          currency: 'EGP',
          ...(input.coupon ? { coupon: input.coupon } : {}),
          items: gaItems,
        },
        { event_id: eventId }
      );
    }

    fireGoogleAdsConversion('purchaseConversionLabel', {
      value,
      transactionId: input.orderNumber,
    });

    // When /api/orders succeeded, the server already fired CAPI/TikTok with the identical `eventId`.
    // Only mirror from browser if the order took the client Firestore fallback path.
    if (!input.skipServerMirror) {
      mirrorEventToServer({
        eventName: 'Purchase',
        eventId,
        value,
        items,
        orderId: input.orderNumber,
        customer: input.customer,
      });
    }
  } catch {}
}

export function trackPixelCompleteRegistration(
  method: 'email' | 'google' | 'phone' = 'email',
  customer?: TrackingCustomerContext
): void {
  if (typeof window === 'undefined') return;
  const eventId = generateTrackingEventId('reg');
  const allowMkt = hasMarketingConsent();
  const allowAna = hasAnalyticsConsent();

  try {
    if (customer) setGoogleEnhancedUserData(customer);

    if (allowMkt && typeof window.fbq === 'function') {
      window.fbq(
        'track',
        'CompleteRegistration',
        { status: true, content_name: method },
        { eventID: eventId }
      );
    }
    if (allowMkt && window.ttq && typeof window.ttq.track === 'function') {
      window.ttq.track(
        'CompleteRegistration',
        { content_name: method },
        { event_id: eventId }
      );
    }
    if (allowAna && typeof window.gtag === 'function') {
      window.gtag('event', 'sign_up', { method });
    }
    if (allowAna) {
      pushDataLayerEvent('sign_up', undefined, { event_id: eventId, method });
    }
    mirrorEventToServer({
      eventName: 'CompleteRegistration',
      eventId,
      customer,
    });
  } catch {}
}

export function trackPixelLead(source: string, value = 0, customer?: TrackingCustomerContext): void {
  if (typeof window === 'undefined') return;
  const eventId = generateTrackingEventId('lead');
  const allowMkt = hasMarketingConsent();
  const allowAna = hasAnalyticsConsent();

  try {
    if (allowMkt && typeof window.fbq === 'function') {
      window.fbq(
        'track',
        'Lead',
        { content_name: source, value, currency: 'EGP' },
        { eventID: eventId }
      );
    }
    if (allowMkt && window.ttq && typeof window.ttq.track === 'function') {
      window.ttq.track(
        'SubmitForm',
        { content_name: source, value, currency: 'EGP' },
        { event_id: eventId }
      );
    }
    if (allowAna && typeof window.gtag === 'function') {
      window.gtag('event', 'generate_lead', {
        currency: 'EGP',
        value,
        method: source,
      });
    }
    if (allowAna) {
      pushDataLayerEvent('generate_lead', undefined, {
        event_id: eventId,
        method: source,
        value,
        currency: 'EGP',
      });
    }
    fireGoogleAdsConversion('leadConversionLabel', { value });
    mirrorEventToServer({
      eventName: 'Lead',
      eventId,
      value,
      customer,
    });
  } catch {}
}

export function trackPixelContact(channel: 'whatsapp' | 'phone' | 'email' | 'support'): void {
  if (typeof window === 'undefined') return;
  const eventId = generateTrackingEventId('cnt');
  const allowMkt = hasMarketingConsent();
  const allowAna = hasAnalyticsConsent();

  try {
    if (allowMkt && typeof window.fbq === 'function') {
      window.fbq('track', 'Contact', { content_name: channel }, { eventID: eventId });
    }
    if (allowMkt && window.ttq && typeof window.ttq.track === 'function') {
      window.ttq.track('Contact', { content_name: channel }, { event_id: eventId });
    }
    if (allowAna && typeof window.gtag === 'function') {
      window.gtag('event', 'generate_lead', {
        method: `contact_${channel}`,
        currency: 'EGP',
      });
    }
    if (allowAna) {
      pushDataLayerEvent('contact', undefined, { event_id: eventId, channel });
    }
    fireGoogleAdsConversion('contactConversionLabel', {});
    mirrorEventToServer({
      eventName: 'Contact',
      eventId,
      contentCategory: channel,
    });
  } catch {}
}
