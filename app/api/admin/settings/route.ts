import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getAdminSession } from '@/lib/firebase/admin-auth';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { extractBearerToken, restSetDoc } from '@/lib/firebase/server-firestore';
import { getGoogleServiceAccessToken } from '@/lib/push/fcm-v1';

export const runtime = 'nodejs';

const ALLOWED_SETTINGS_DOCS = new Set([
  'payment_methods',
  'shipping',
  'global',
  'announcement_bar',
  'hero_carousel',
  'main_categories',
  'seo',
  'pixels',
]);

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((v) => v !== undefined)
      .map((v) => stripUndefinedDeep(v)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

async function tryGetAdminDb() {
  if (
    (!process.env.FIREBASE_ADMIN_PROJECT_ID ||
      !process.env.FIREBASE_ADMIN_CLIENT_EMAIL ||
      !process.env.FIREBASE_ADMIN_PRIVATE_KEY) &&
    !process.env.FIREBASE_SERVICE_ACCOUNT_KEY
  ) {
    return null;
  }
  try {
    const mod = await import('@/lib/firebase/admin');
    return mod.adminDb;
  } catch (err) {
    console.warn('[API /admin/settings] Admin SDK unavailable:', err);
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const docId = typeof body?.docId === 'string' ? body.docId.trim() : '';
    const data = body?.data;
    const merge = body?.merge !== false;

    if (!docId || !ALLOWED_SETTINGS_DOCS.has(docId)) {
      return NextResponse.json({ success: false, error: 'Invalid settings document ID' }, { status: 400 });
    }

    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return NextResponse.json({ success: false, error: 'Invalid settings payload' }, { status: 400 });
    }

    const cleanData = stripUndefinedDeep({
      ...data,
      updatedAt: new Date().toISOString(),
    });

    const adminDb = await tryGetAdminDb();
    if (adminDb) {
      await adminDb
        .collection(COLLECTIONS.WEBSITE_SETTINGS)
        .doc(docId)
        .set(cleanData, { merge });

      if (body?.syncDoc && typeof body.syncDoc === 'object') {
        const syncDocId = typeof body.syncDoc.docId === 'string' ? body.syncDoc.docId.trim() : '';
        const syncData = body.syncDoc.data;
        if (syncDocId && ALLOWED_SETTINGS_DOCS.has(syncDocId) && syncData && typeof syncData === 'object') {
          await adminDb
            .collection(COLLECTIONS.WEBSITE_SETTINGS)
            .doc(syncDocId)
            .set(stripUndefinedDeep({ ...syncData, updatedAt: new Date().toISOString() }), { merge: true });
        }
      }
    } else {
      const sa = await getGoogleServiceAccessToken().catch(() => null);
      const authToken = sa?.accessToken || extractBearerToken(req);
      if (!authToken) {
        return NextResponse.json(
          { success: false, error: 'Missing admin auth token' },
          { status: 401 }
        );
      }
      await restSetDoc(COLLECTIONS.WEBSITE_SETTINGS, docId, cleanData, authToken, merge);

      if (body?.syncDoc && typeof body.syncDoc === 'object') {
        const syncDocId = typeof body.syncDoc.docId === 'string' ? body.syncDoc.docId.trim() : '';
        const syncData = body.syncDoc.data;
        if (syncDocId && ALLOWED_SETTINGS_DOCS.has(syncDocId) && syncData && typeof syncData === 'object') {
          await restSetDoc(
            COLLECTIONS.WEBSITE_SETTINGS,
            syncDocId,
            stripUndefinedDeep({ ...syncData, updatedAt: new Date().toISOString() }),
            authToken,
            true
          );
        }
      }
    }

    // Revalidate storefront routes immediately
    try {
      revalidatePath('/ar', 'layout');
      revalidatePath('/en', 'layout');
      revalidatePath('/ar/checkout');
      revalidatePath('/en/checkout');
      revalidatePath('/ar/cart');
      revalidatePath('/en/cart');
    } catch {}

    return NextResponse.json({ success: true, docId });
  } catch (err: any) {
    console.error('[API /admin/settings] Save failed:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to save settings' },
      { status: 500 }
    );
  }
}
