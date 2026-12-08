import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession, verifyFirebaseIdToken } from '@/lib/firebase/admin-auth';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getWebsiteSettingRest } from '@/lib/firebase/rest';
import { extractBearerToken, restSetDoc } from '@/lib/firebase/server-firestore';
import { getGoogleServiceAccessToken } from '@/lib/push/fcm-v1';
import {
  DEFAULT_APP_UPDATE_CONFIG,
  mergeAppUpdateConfig,
  type AppUpdateConfig,
} from '@/lib/app-update/config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET /api/app-update -> Public endpoint checked by GIVORA.apk & GIVORA-Admin.apk on launch/resume
export async function GET() {
  try {
    const raw = await getWebsiteSettingRest<Partial<AppUpdateConfig>>('app_updates');
    const config = mergeAppUpdateConfig(raw);
    return NextResponse.json(
      { success: true, config },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch {
    return NextResponse.json(
      { success: true, config: DEFAULT_APP_UPDATE_CONFIG },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  }
}

// POST /api/app-update -> Admin-authenticated endpoint to publish/manage in-app update announcements
export async function POST(req: NextRequest) {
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

    const body = await req.json().catch(() => ({}));
    const nextConfig: AppUpdateConfig = {
      ...mergeAppUpdateConfig(body),
      updatedAt: new Date().toISOString(),
    };

    const access = await getGoogleServiceAccessToken().catch(() => null);
    const token = access?.accessToken || extractBearerToken(req);
    if (!token) {
      return NextResponse.json({ success: false, error: 'Missing server credentials' }, { status: 500 });
    }

    await restSetDoc(COLLECTIONS.WEBSITE_SETTINGS, 'app_updates', nextConfig, token, false);

    return NextResponse.json({ success: true, config: nextConfig });
  } catch (err: any) {
    console.error('[API /app-update POST] Error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to save app update settings' },
      { status: 500 }
    );
  }
}
