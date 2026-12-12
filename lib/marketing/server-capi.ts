// ============================================================
// GIVORA — SERVER-SIDE CONVERSIONS ENGINE
// Dispatches deduplicated, SHA-256 Advanced-Matched server events to:
//   • Meta Conversions API (Graph API v21.0)
//   • TikTok Events API 2.0 (Open API v1.3)
// Zero third-party SDK dependencies | Tokens stay strictly server-side.
// ============================================================

import crypto from 'crypto';
import { getWebsiteSettingRest } from '@/lib/firebase/rest';
import {
  mergePixelsConfig,
  type MarketingPixelsConfig,
  type PixelProductItem,
  type ServerMirrorEventName,
  type TrackingCustomerContext,
} from './pixels';
import type { AttributionSnapshot } from './attribution';

const META_GRAPH_VERSION = 'v21.0';
const TIKTOK_EVENTS_ENDPOINT = 'https://business-api.tiktok.com/open_api/v1.3/event/track/';

export interface ServerTrackingInput {
  eventName: ServerMirrorEventName;
  eventId: string;
  eventSourceUrl?: string;
  currency?: string;
  value?: number;
  items?: PixelProductItem[];
  orderId?: string;
  searchString?: string;
  contentCategory?: string;
  customer?: TrackingCustomerContext;
  attribution?: AttributionSnapshot;
  clientIp?: string;
  userAgent?: string;
}

export interface ServerDispatchResult {
  meta: { sent: boolean; skippedReason?: string; status?: number };
  tiktok: { sent: boolean; skippedReason?: string; status?: number };
}

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function normalizeEmail(raw?: string): string {
  const s = (raw || '').trim().toLowerCase();
  return s.includes('@') ? s : '';
}

function normalizeEgyptPhoneDigits(raw?: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length < 8) return '';
  if (digits.startsWith('20')) return digits;
  if (digits.startsWith('0')) return `2${digits}`;
  return `20${digits}`;
}

function normalizeAlpha(raw?: string): string {
  return (raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z\u0600-\u06ff0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function mapTikTokEventName(eventName: ServerMirrorEventName): string {
  switch (eventName) {
    case 'Purchase':
      return 'CompletePayment';
    case 'Lead':
      return 'SubmitForm';
    default:
      return eventName;
  }
}

export function getServerCapiStatus() {
  return {
    metaCapiConfigured: Boolean(process.env.META_CAPI_ACCESS_TOKEN?.trim()),
    metaTestMode: Boolean(process.env.META_TEST_EVENT_CODE?.trim()),
    tiktokEventsApiConfigured: Boolean(process.env.TIKTOK_EVENTS_API_ACCESS_TOKEN?.trim()),
    tiktokTestMode: Boolean(process.env.TIKTOK_TEST_EVENT_CODE?.trim()),
  };
}

/**
 * Dispatches matching server-side events to Meta Conversions API and TikTok Events API 2.0
 * in parallel using the exact same `eventId` as the browser pixel for strict deduplication.
 */
export async function dispatchServerConversionEvent(
  input: ServerTrackingInput
): Promise<ServerDispatchResult> {
  const result: ServerDispatchResult = {
    meta: { sent: false, skippedReason: 'not_configured' },
    tiktok: { sent: false, skippedReason: 'not_configured' },
  };

  const metaToken = (process.env.META_CAPI_ACCESS_TOKEN || '').trim();
  const tiktokToken = (process.env.TIKTOK_EVENTS_API_ACCESS_TOKEN || '').trim();
  if (!metaToken && !tiktokToken) {
    return result;
  }

  const rawPixels = await getWebsiteSettingRest<MarketingPixelsConfig>('pixels').catch(() => null);
  const cfg = mergePixelsConfig(rawPixels);

  const metaPixelId = (process.env.META_PIXEL_ID || cfg.meta.pixelId || '').trim();
  const tiktokPixelId = (process.env.TIKTOK_PIXEL_ID || cfg.tiktok.pixelId || '').trim();

  const eventTimeSec = Math.floor(Date.now() / 1000);
  const currency = (input.currency || 'EGP').toUpperCase();
  const value = typeof input.value === 'number' && Number.isFinite(input.value) ? input.value : undefined;
  const items = Array.isArray(input.items) ? input.items.slice(0, 50) : [];

  // Normalized & SHA-256 hashed customer data (never logged in plaintext)
  const emailNorm = normalizeEmail(input.customer?.email);
  const phoneDigits = normalizeEgyptPhoneDigits(input.customer?.phone);
  const firstNameNorm = normalizeAlpha(input.customer?.firstName);
  const lastNameNorm = normalizeAlpha(input.customer?.lastName);
  const cityNorm = normalizeAlpha(input.customer?.city);
  const extIdNorm = (input.customer?.externalId || '').trim();

  const tasks: Promise<void>[] = [];

  // ── 1. META CONVERSIONS API (Graph API v21.0) ──
  if (metaToken && metaPixelId && (cfg.meta.enabled || process.env.META_PIXEL_ID)) {
    tasks.push(
      (async () => {
        try {
          const userData: Record<string, any> = {
            country: [sha256('eg')],
          };
          if (emailNorm) userData.em = [sha256(emailNorm)];
          if (phoneDigits) userData.ph = [sha256(phoneDigits)];
          if (firstNameNorm) userData.fn = [sha256(firstNameNorm)];
          if (lastNameNorm) userData.ln = [sha256(lastNameNorm)];
          if (cityNorm) userData.ct = [sha256(cityNorm)];
          if (extIdNorm) userData.external_id = [sha256(extIdNorm)];
          if (input.clientIp) userData.client_ip_address = input.clientIp;
          if (input.userAgent) userData.client_user_agent = input.userAgent;
          if (input.attribution?.fbp) userData.fbp = input.attribution.fbp;
          if (input.attribution?.fbc) userData.fbc = input.attribution.fbc;

          const customData: Record<string, any> = {};
          if (value !== undefined) {
            customData.value = value;
            customData.currency = currency;
          }
          if (items.length > 0) {
            customData.content_type = 'product';
            customData.content_ids = items.map((i) => i.id);
            customData.contents = items.map((i) => ({
              id: i.id,
              quantity: Math.max(1, Number(i.quantity) || 1),
              item_price: Number(i.price) || 0,
            }));
            customData.num_items = items.reduce((s, i) => s + Math.max(1, Number(i.quantity) || 1), 0);
          }
          if (input.orderId) customData.order_id = input.orderId;
          if (input.searchString) customData.search_string = input.searchString;
          if (input.contentCategory) customData.content_category = input.contentCategory;

          const body: Record<string, any> = {
            data: [
              {
                event_name: input.eventName,
                event_time: eventTimeSec,
                event_id: input.eventId,
                action_source: 'website',
                ...(input.eventSourceUrl ? { event_source_url: input.eventSourceUrl } : {}),
                user_data: userData,
                ...(Object.keys(customData).length > 0 ? { custom_data: customData } : {}),
              },
            ],
          };

          const testCode = (process.env.META_TEST_EVENT_CODE || '').trim();
          if (testCode) body.test_event_code = testCode;

          const url = `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(metaPixelId)}/events?access_token=${encodeURIComponent(metaToken)}`;
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            cache: 'no-store',
          });

          result.meta = { sent: res.ok, status: res.status };
          if (!res.ok) {
            console.warn(`[Meta CAPI] Event ${input.eventName} (${input.eventId}) HTTP ${res.status}`);
          }
        } catch (err: any) {
          result.meta = { sent: false, skippedReason: err?.message || 'network_error' };
        }
      })()
    );
  } else if (metaToken && !metaPixelId) {
    result.meta = { sent: false, skippedReason: 'missing_pixel_id' };
  }

  // ── 2. TIKTOK EVENTS API 2.0 (Open API v1.3) ──
  if (tiktokToken && tiktokPixelId && (cfg.tiktok.enabled || process.env.TIKTOK_PIXEL_ID)) {
    tasks.push(
      (async () => {
        try {
          const user: Record<string, any> = {};
          if (emailNorm) user.email = sha256(emailNorm);
          if (phoneDigits) user.phone = sha256(`+${phoneDigits}`);
          if (extIdNorm) user.external_id = sha256(extIdNorm);
          if (input.attribution?.ttp) user.ttp = input.attribution.ttp;
          if (input.attribution?.ttclid) user.ttclid = input.attribution.ttclid;
          if (input.clientIp) user.ip = input.clientIp;
          if (input.userAgent) user.user_agent = input.userAgent;

          const properties: Record<string, any> = {};
          if (value !== undefined) {
            properties.value = value;
            properties.currency = currency;
          }
          if (items.length > 0) {
            properties.contents = items.map((i) => ({
              content_id: i.id,
              content_type: 'product',
              content_name: i.name,
              brand: i.brand || 'GIVORA',
              price: Number(i.price) || 0,
              quantity: Math.max(1, Number(i.quantity) || 1),
            }));
          }
          if (input.orderId) properties.order_id = input.orderId;
          if (input.searchString) properties.search_string = input.searchString;

          const body: Record<string, any> = {
            event_source: 'web',
            event_source_id: tiktokPixelId,
            data: [
              {
                event: mapTikTokEventName(input.eventName),
                event_time: eventTimeSec,
                event_id: input.eventId,
                user,
                ...(input.eventSourceUrl
                  ? {
                      page: {
                        url: input.eventSourceUrl,
                        ...(input.attribution?.referrer ? { referrer: input.attribution.referrer } : {}),
                      },
                    }
                  : {}),
                ...(Object.keys(properties).length > 0 ? { properties } : {}),
              },
            ],
          };

          const ttTestCode = (process.env.TIKTOK_TEST_EVENT_CODE || '').trim();
          if (ttTestCode) body.test_event_code = ttTestCode;

          const res = await fetch(TIKTOK_EVENTS_ENDPOINT, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Access-Token': tiktokToken,
            },
            body: JSON.stringify(body),
            cache: 'no-store',
          });

          result.tiktok = { sent: res.ok, status: res.status };
          if (!res.ok) {
            console.warn(`[TikTok Events API] Event ${input.eventName} (${input.eventId}) HTTP ${res.status}`);
          }
        } catch (err: any) {
          result.tiktok = { sent: false, skippedReason: err?.message || 'network_error' };
        }
      })()
    );
  } else if (tiktokToken && !tiktokPixelId) {
    result.tiktok = { sent: false, skippedReason: 'missing_pixel_id' };
  }

  if (tasks.length > 0) {
    await Promise.race([
      Promise.allSettled(tasks),
      new Promise((resolve) => setTimeout(resolve, 3500)),
    ]);
  }

  return result;
}
