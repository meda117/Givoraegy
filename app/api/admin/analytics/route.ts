import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession, verifyFirebaseIdToken } from '@/lib/firebase/admin-auth';
import {
  extractBearerToken,
  restGetDoc,
  restListCollection,
} from '@/lib/firebase/server-firestore';
import { getGoogleServiceAccessToken } from '@/lib/push/fcm-v1';
import {
  TRAFFIC_SOURCE_KEYS,
  getCairoDateString,
  shiftDateString,
  type TrafficSourceKey,
} from '@/lib/analytics/sources';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function normalizeSources(raw: any): Record<TrafficSourceKey, number> {
  const out = {} as Record<TrafficSourceKey, number>;
  for (const key of TRAFFIC_SOURCE_KEYS) {
    out[key] = Number(raw?.[key]) || 0;
  }
  return out;
}

function normalizeDevices(raw: any): { app: number; mobile: number; desktop: number } {
  return {
    app: Number(raw?.app) || 0,
    mobile: Number(raw?.mobile) || 0,
    desktop: Number(raw?.desktop) || 0,
  };
}

function normalizeHourly(raw: any): Array<{ hour: number; label: string; views: number }> {
  const arr: Array<{ hour: number; label: string; views: number }> = [];
  for (let h = 0; h < 24; h++) {
    const key = `h${String(h).padStart(2, '0')}`;
    const label12 =
      h === 0 ? '12 ص' : h < 12 ? `${h} ص` : h === 12 ? '12 م' : `${h - 12} م`;
    arr.push({
      hour: h,
      label: label12,
      views: Number(raw?.[key]) || 0,
    });
  }
  return arr;
}

function normalizeDayDoc(date: string, doc: Record<string, any> | null) {
  const topProductsRaw = doc?.topProducts && typeof doc.topProducts === 'object' ? doc.topProducts : {};
  const topProducts = Object.entries(topProductsRaw)
    .map(([slugKey, count]) => ({
      slugKey,
      views: Number(count) || 0,
    }))
    .filter((x) => x.views > 0)
    .sort((a, b) => b.views - a.views)
    .slice(0, 8);

  return {
    date,
    totalViews: Number(doc?.totalViews) || 0,
    uniqueVisitors: Number(doc?.uniqueVisitors) || 0,
    sources: normalizeSources(doc?.sources),
    sourceUniques: normalizeSources(doc?.sourceUniques),
    devices: normalizeDevices(doc?.devices),
    hourly: normalizeHourly(doc?.hourly),
    topProducts,
    updatedAt: String(doc?.updatedAt || ''),
  };
}

/**
 * GET /api/admin/analytics?date=YYYY-MM-DD&days=14
 * Returns live daily & all-time traffic stats, source attribution (TikTok, Facebook, Instagram,
 * Google, WhatsApp, App, Direct, Other), historical calendar lookup, and daily trend series.
 */
export async function GET(req: NextRequest) {
  try {
    let session: { uid: string; email: string } | null = await getAdminSession();
    if (!session) {
      const bearer = extractBearerToken(req);
      if (bearer) {
        const verified = await verifyFirebaseIdToken(bearer).catch(() => null);
        const initialAdminEmail = (process.env.INITIAL_ADMIN_EMAIL || '').trim().toLowerCase();
        if (verified && (!initialAdminEmail || verified.email.toLowerCase() === initialAdminEmail)) {
          session = { uid: verified.uid, email: verified.email };
        }
      }
    }
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const access = await getGoogleServiceAccessToken().catch(() => null);
    const token = access?.accessToken || extractBearerToken(req);
    if (!token) {
      return NextResponse.json({ success: false, error: 'Missing analytics credentials' }, { status: 500 });
    }

    const { searchParams } = new URL(req.url);
    const todayStr = getCairoDateString();
    const yesterdayStr = shiftDateString(todayStr, -1);

    const reqDate = (searchParams.get('date') || '').trim();
    const selectedDate = /^\d{4}-\d{2}-\d{2}$/.test(reqDate) ? reqDate : todayStr;
    const daysParam = Math.min(30, Math.max(7, Number(searchParams.get('days')) || 14));

    // Fetch all daily docs + totals doc in parallel
    const [allDailyDocs, totalsDoc] = await Promise.all([
      restListCollection('analytics_daily', token, 300).catch(() => []),
      restGetDoc('analytics_meta', 'totals', token).catch(() => null),
    ]);

    const dayMap = new Map<string, Record<string, any>>();
    for (const d of allDailyDocs) {
      const key = String(d.date || d.id || '');
      if (/^\d{4}-\d{2}-\d{2}$/.test(key)) {
        dayMap.set(key, d);
      }
    }

    const availableDates = Array.from(dayMap.keys()).sort((a, b) => b.localeCompare(a));

    const selectedDay = normalizeDayDoc(selectedDate, dayMap.get(selectedDate) || null);
    const today = normalizeDayDoc(todayStr, dayMap.get(todayStr) || null);
    const yesterday = normalizeDayDoc(yesterdayStr, dayMap.get(yesterdayStr) || null);

    // Build chronological trend series ending on todayStr
    const dailySeries = [];
    for (let i = daysParam - 1; i >= 0; i--) {
      const ds = shiftDateString(todayStr, -i);
      const doc = dayMap.get(ds);
      dailySeries.push({
        date: ds,
        totalViews: Number(doc?.totalViews) || 0,
        uniqueVisitors: Number(doc?.uniqueVisitors) || 0,
        sources: normalizeSources(doc?.sources),
      });
    }

    // Recompute fallback totals from daily docs if totals doc doesn't exist yet
    let totalViews = Number(totalsDoc?.totalViews) || 0;
    let totalUniqueVisitors = Number(totalsDoc?.totalUniqueVisitors) || 0;
    let totalSources = normalizeSources(totalsDoc?.sources);
    let totalSourceUniques = normalizeSources(totalsDoc?.sourceUniques);
    let totalDevices = normalizeDevices(totalsDoc?.devices);

    if (totalViews === 0 && allDailyDocs.length > 0) {
      for (const doc of allDailyDocs) {
        totalViews += Number(doc.totalViews) || 0;
        totalUniqueVisitors += Number(doc.uniqueVisitors) || 0;
        for (const k of TRAFFIC_SOURCE_KEYS) {
          totalSources[k] += Number(doc.sources?.[k]) || 0;
          totalSourceUniques[k] += Number(doc.sourceUniques?.[k]) || 0;
        }
        totalDevices.app += Number(doc.devices?.app) || 0;
        totalDevices.mobile += Number(doc.devices?.mobile) || 0;
        totalDevices.desktop += Number(doc.devices?.desktop) || 0;
      }
    }

    return NextResponse.json(
      {
        success: true,
        todayDate: todayStr,
        selectedDate,
        selectedDay,
        today,
        yesterday,
        dailySeries,
        availableDates,
        totals: {
          totalViews,
          totalUniqueVisitors,
          sumDailyUniques: Number(totalsDoc?.sumDailyUniques) || totalUniqueVisitors,
          sources: totalSources,
          sourceUniques: totalSourceUniques,
          devices: totalDevices,
          firstDate: availableDates[availableDates.length - 1] || todayStr,
          updatedAt: String(totalsDoc?.updatedAt || ''),
        },
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    console.error('[API /admin/analytics] Error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to load analytics' },
      { status: 500 }
    );
  }
}
