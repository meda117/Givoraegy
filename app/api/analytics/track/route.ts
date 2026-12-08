import { NextRequest, NextResponse } from 'next/server';
import { getGoogleServiceAccessToken } from '@/lib/push/fcm-v1';
import {
  TRAFFIC_SOURCE_KEYS,
  detectTrafficSource,
  detectDeviceCategory,
  getCairoDateString,
  getCairoHourKey,
  isLikelyBot,
  type TrafficSourceKey,
  type DeviceCategory,
} from '@/lib/analytics/sources';

export const runtime = 'nodejs';

const PROJECT_ID =
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
  process.env.FIREBASE_ADMIN_PROJECT_ID ||
  'givora-11820';

const COMMIT_URL = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents:commit`;
const DOC_PREFIX = `projects/${PROJECT_ID}/databases/(default)/documents`;

const VALID_SOURCES = new Set<string>(TRAFFIC_SOURCE_KEYS);
const VALID_DEVICES = new Set<string>(['app', 'mobile', 'desktop']);

function sanitizeFieldKey(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

/**
 * POST /api/analytics/track
 * Fast, privacy-friendly, atomic Firestore REST traffic & attribution counter.
 * Increments both `analytics_daily/{YYYY-MM-DD}` and `analytics_meta/totals` in a single atomic commit.
 */
export async function POST(req: NextRequest) {
  try {
    const ua = req.headers.get('user-agent') || '';
    if (isLikelyBot(ua)) {
      return NextResponse.json({ ok: true, skipped: 'bot' });
    }
    // Never count Admin App or Admin pages in storefront visitor traffic
    if (/GivoraAdminAndroidApp/i.test(ua)) {
      return NextResponse.json({ ok: true, skipped: 'admin_app' });
    }

    const body = await req.json().catch(() => ({}));
    const pathname = String(body?.path || '').slice(0, 220);
    if (pathname.includes('/admin')) {
      return NextResponse.json({ ok: true, skipped: 'admin_path' });
    }

    const isApp = Boolean(body?.isApp) || /GivoraAndroidApp/i.test(ua);
    const providedSource = String(body?.source || '').toLowerCase();
    const source: TrafficSourceKey = VALID_SOURCES.has(providedSource)
      ? (providedSource as TrafficSourceKey)
      : detectTrafficSource({
          utmSource: body?.utmSource,
          utmMedium: body?.utmMedium,
          referrer: body?.referrer,
          search: body?.search,
          userAgent: ua,
          isApp,
        });

    const providedDevice = String(body?.device || '').toLowerCase();
    const device: DeviceCategory = VALID_DEVICES.has(providedDevice)
      ? (providedDevice as DeviceCategory)
      : detectDeviceCategory(ua, isApp);

    const isUniqueToday = Boolean(body?.isUniqueToday);
    const isUniqueAllTime = Boolean(body?.isUniqueAllTime);
    const productSlugRaw = typeof body?.productSlug === 'string' ? body.productSlug.trim() : '';
    const productKey = productSlugRaw ? sanitizeFieldKey(productSlugRaw) : '';

    const access = await getGoogleServiceAccessToken().catch(() => null);
    if (!access?.accessToken) {
      return NextResponse.json({ ok: false, skipped: 'no_auth' });
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const dateStr = getCairoDateString(now);
    const hourKey = getCairoHourKey(now);

    const dailyDocName = `${DOC_PREFIX}/analytics_daily/${dateStr}`;
    const totalsDocName = `${DOC_PREFIX}/analytics_meta/totals`;

    const dailyTransforms: Array<Record<string, any>> = [
      { fieldPath: 'totalViews', increment: { integerValue: '1' } },
      { fieldPath: `sources.${source}`, increment: { integerValue: '1' } },
      { fieldPath: `devices.${device}`, increment: { integerValue: '1' } },
      { fieldPath: `hourly.${hourKey}`, increment: { integerValue: '1' } },
    ];
    if (isUniqueToday) {
      dailyTransforms.push(
        { fieldPath: 'uniqueVisitors', increment: { integerValue: '1' } },
        { fieldPath: `sourceUniques.${source}`, increment: { integerValue: '1' } }
      );
    }
    if (productKey) {
      dailyTransforms.push({
        fieldPath: `topProducts.${productKey}`,
        increment: { integerValue: '1' },
      });
    }

    const totalsTransforms: Array<Record<string, any>> = [
      { fieldPath: 'totalViews', increment: { integerValue: '1' } },
      { fieldPath: `sources.${source}`, increment: { integerValue: '1' } },
      { fieldPath: `devices.${device}`, increment: { integerValue: '1' } },
    ];
    if (isUniqueAllTime) {
      totalsTransforms.push(
        { fieldPath: 'totalUniqueVisitors', increment: { integerValue: '1' } },
        { fieldPath: `sourceUniques.${source}`, increment: { integerValue: '1' } }
      );
    }
    if (isUniqueToday) {
      totalsTransforms.push({ fieldPath: 'sumDailyUniques', increment: { integerValue: '1' } });
    }

    const commitRes = await fetch(COMMIT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${access.accessToken}`,
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: dailyDocName,
              fields: {
                date: { stringValue: dateStr },
                updatedAt: { stringValue: nowIso },
              },
            },
            updateMask: { fieldPaths: ['date', 'updatedAt'] },
            updateTransforms: dailyTransforms,
          },
          {
            update: {
              name: totalsDocName,
              fields: {
                lastDate: { stringValue: dateStr },
                updatedAt: { stringValue: nowIso },
              },
            },
            updateMask: { fieldPaths: ['lastDate', 'updatedAt'] },
            updateTransforms: totalsTransforms,
          },
        ],
      }),
      cache: 'no-store',
    });

    return NextResponse.json({
      ok: commitRes.ok,
      date: dateStr,
      source,
      device,
    });
  } catch (err: any) {
    console.warn('[API /analytics/track] Warning:', err?.message || err);
    return NextResponse.json({ ok: false });
  }
}
