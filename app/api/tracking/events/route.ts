import { NextRequest, NextResponse } from 'next/server';
import {
  dispatchServerConversionEvent,
  getServerCapiStatus,
} from '@/lib/marketing/server-capi';
import type { ServerMirrorEventName } from '@/lib/marketing/pixels';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_EVENTS = new Set<ServerMirrorEventName>([
  'PageView',
  'ViewContent',
  'Search',
  'AddToCart',
  'InitiateCheckout',
  'AddPaymentInfo',
  'Purchase',
  'Lead',
  'CompleteRegistration',
  'Contact',
]);

function extractClientIp(request: NextRequest): string {
  const fwd = request.headers.get('x-forwarded-for') || '';
  if (fwd) {
    const first = fwd.split(',')[0]?.trim();
    if (first) return first;
  }
  return request.headers.get('x-real-ip')?.trim() || '';
}

/**
 * GET /api/tracking/events
 * Safe status check (returns ONLY booleans, NEVER exposes secrets or tokens).
 */
export async function GET() {
  return NextResponse.json(
    {
      success: true,
      ...getServerCapiStatus(),
    },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } }
  );
}

/**
 * POST /api/tracking/events
 * Validates and dispatches browser-synced server-side events to Meta CAPI & TikTok Events API 2.0
 * with identical `event_id` for 100% deduplication.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid payload' }, { status: 400 });
    }

    const eventName = String(body.eventName || '').trim() as ServerMirrorEventName;
    const eventId = String(body.eventId || '').trim().slice(0, 128);

    if (!ALLOWED_EVENTS.has(eventName) || eventId.length < 4 || !/^[a-zA-Z0-9_-]+$/.test(eventId)) {
      return NextResponse.json({ success: false, error: 'Invalid eventName or eventId' }, { status: 400 });
    }

    const eventSourceUrl =
      typeof body.eventSourceUrl === 'string' && /^https?:\/\//i.test(body.eventSourceUrl)
        ? body.eventSourceUrl.slice(0, 1024)
        : undefined;

    const value =
      body.value !== undefined && Number.isFinite(Number(body.value)) && Number(body.value) >= 0
        ? Number(body.value)
        : undefined;

    const items = Array.isArray(body.items)
      ? body.items.slice(0, 50).map((it: any) => ({
          id: String(it?.id || '').trim().slice(0, 128),
          name: String(it?.name || '').trim().slice(0, 200),
          price: Math.max(0, Number(it?.price) || 0),
          quantity: Math.max(1, Math.min(100, Number(it?.quantity) || 1)),
          category: typeof it?.category === 'string' ? it.category.slice(0, 120) : undefined,
          brand: typeof it?.brand === 'string' ? it.brand.slice(0, 80) : 'GIVORA',
        })).filter((it: any) => Boolean(it.id))
      : undefined;

    const result = await dispatchServerConversionEvent({
      eventName,
      eventId,
      eventSourceUrl,
      currency: typeof body.currency === 'string' ? body.currency.slice(0, 8).toUpperCase() : 'EGP',
      value,
      items,
      orderId: typeof body.orderId === 'string' ? body.orderId.trim().slice(0, 80) : undefined,
      searchString: typeof body.searchString === 'string' ? body.searchString.trim().slice(0, 200) : undefined,
      contentCategory:
        typeof body.contentCategory === 'string' ? body.contentCategory.trim().slice(0, 120) : undefined,
      customer:
        body.customer && typeof body.customer === 'object'
          ? {
              email: typeof body.customer.email === 'string' ? body.customer.email.slice(0, 254) : undefined,
              phone: typeof body.customer.phone === 'string' ? body.customer.phone.slice(0, 32) : undefined,
              firstName: typeof body.customer.firstName === 'string' ? body.customer.firstName.slice(0, 80) : undefined,
              lastName: typeof body.customer.lastName === 'string' ? body.customer.lastName.slice(0, 80) : undefined,
              city: typeof body.customer.city === 'string' ? body.customer.city.slice(0, 100) : undefined,
              externalId: typeof body.customer.externalId === 'string' ? body.customer.externalId.slice(0, 128) : undefined,
            }
          : undefined,
      attribution:
        body.attribution && typeof body.attribution === 'object'
          ? {
              fbp: typeof body.attribution.fbp === 'string' ? body.attribution.fbp.slice(0, 180) : undefined,
              fbc: typeof body.attribution.fbc === 'string' ? body.attribution.fbc.slice(0, 240) : undefined,
              ttp: typeof body.attribution.ttp === 'string' ? body.attribution.ttp.slice(0, 180) : undefined,
              ttclid: typeof body.attribution.ttclid === 'string' ? body.attribution.ttclid.slice(0, 240) : undefined,
              referrer: typeof body.attribution.referrer === 'string' ? body.attribution.referrer.slice(0, 300) : undefined,
            }
          : undefined,
      clientIp: extractClientIp(request),
      userAgent: (request.headers.get('user-agent') || '').slice(0, 400),
    });

    return NextResponse.json({ success: true, eventId, dispatched: result });
  } catch (err: any) {
    console.error('[API /tracking/events] Error:', err?.message || 'unknown');
    return NextResponse.json({ success: false, error: 'Tracking dispatch failed' }, { status: 500 });
  }
}
