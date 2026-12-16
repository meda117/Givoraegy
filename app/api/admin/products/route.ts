import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getAdminSession, verifyFirebaseIdToken } from '@/lib/firebase/admin-auth';
import { COLLECTIONS } from '@/lib/firebase/collections';
import {
  extractBearerToken,
  restDeleteDoc,
  restSetDoc,
} from '@/lib/firebase/server-firestore';
import { getGoogleServiceAccessToken } from '@/lib/push/fcm-v1';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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
  } catch {
    return null;
  }
}

async function authenticateAdmin(req: NextRequest) {
  const session = await getAdminSession();
  const bearerToken = extractBearerToken(req);
  let verifiedUser: { uid: string; email?: string } | null = null;
  if (!session && bearerToken) {
    verifiedUser = await verifyFirebaseIdToken(bearerToken);
  }
  if (!session && !verifiedUser) {
    return null;
  }
  const serviceAuth = await getGoogleServiceAccessToken().catch(() => null);
  const authToken = serviceAuth?.accessToken || bearerToken;
  return { authToken };
}

function revalidateProductPaths(slugAr?: string, slugEn?: string) {
  try {
    revalidatePath('/ar', 'layout');
    revalidatePath('/en', 'layout');
    revalidatePath('/ar/gift-boxes');
    revalidatePath('/en/gift-boxes');
    revalidatePath('/ar/trending-gifts');
    revalidatePath('/en/trending-gifts');
    revalidatePath('/api/feeds/catalog');
    if (slugAr) revalidatePath(`/ar/products/${slugAr}`);
    if (slugEn) revalidatePath(`/en/products/${slugEn}`);
  } catch {}
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateAdmin(req);
    if (!auth) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const productId = String(body?.productId || body?.data?.id || '').trim();
    const rawData = body?.data;
    const merge = body?.merge !== false;

    if (!productId || !rawData || typeof rawData !== 'object' || Array.isArray(rawData)) {
      return NextResponse.json(
        { success: false, error: 'Missing productId or product data' },
        { status: 400 }
      );
    }

    const cleanData = stripUndefinedDeep({
      ...rawData,
      id: productId,
      updatedAt: rawData.updatedAt || new Date().toISOString(),
    });

    const adminDb = await tryGetAdminDb();
    if (adminDb) {
      await adminDb.collection(COLLECTIONS.PRODUCTS).doc(productId).set(cleanData, { merge });
    } else {
      if (!auth.authToken) {
        return NextResponse.json(
          { success: false, error: 'Server Firestore credentials not configured' },
          { status: 503 }
        );
      }
      await restSetDoc(COLLECTIONS.PRODUCTS, productId, cleanData, auth.authToken, merge);
    }

    const slugAr = typeof cleanData.slug === 'object' ? cleanData.slug?.ar : cleanData.slug;
    const slugEn = typeof cleanData.slug === 'object' ? cleanData.slug?.en : cleanData.slug;
    revalidateProductPaths(slugAr, slugEn);

    return NextResponse.json({ success: true, productId });
  } catch (err: any) {
    console.error('[api/admin/products POST] Error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to save product' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await authenticateAdmin(req);
    if (!auth) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const productId = String(body?.productId || '').trim();
    const rawUpdates = body?.updates;

    if (!productId || !rawUpdates || typeof rawUpdates !== 'object' || Array.isArray(rawUpdates)) {
      return NextResponse.json(
        { success: false, error: 'Missing productId or updates' },
        { status: 400 }
      );
    }

    const cleanUpdates = stripUndefinedDeep({
      ...rawUpdates,
      updatedAt: new Date().toISOString(),
    });

    const adminDb = await tryGetAdminDb();
    if (adminDb) {
      await adminDb
        .collection(COLLECTIONS.PRODUCTS)
        .doc(productId)
        .set(cleanUpdates, { merge: true });
    } else {
      if (!auth.authToken) {
        return NextResponse.json(
          { success: false, error: 'Server Firestore credentials not configured' },
          { status: 503 }
        );
      }
      await restSetDoc(COLLECTIONS.PRODUCTS, productId, cleanUpdates, auth.authToken, true);
    }

    const slugAr = typeof cleanUpdates.slug === 'object' ? cleanUpdates.slug?.ar : cleanUpdates.slug;
    const slugEn = typeof cleanUpdates.slug === 'object' ? cleanUpdates.slug?.en : cleanUpdates.slug;
    revalidateProductPaths(slugAr, slugEn);

    return NextResponse.json({ success: true, productId });
  } catch (err: any) {
    console.error('[api/admin/products PATCH] Error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to update product' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await authenticateAdmin(req);
    if (!auth) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const body = await req.json().catch(() => ({}));
    const productId = String(searchParams.get('id') || body?.productId || '').trim();

    if (!productId) {
      return NextResponse.json({ success: false, error: 'Missing productId' }, { status: 400 });
    }

    const adminDb = await tryGetAdminDb();
    if (adminDb) {
      await adminDb.collection(COLLECTIONS.PRODUCTS).doc(productId).delete();
    } else {
      if (!auth.authToken) {
        return NextResponse.json(
          { success: false, error: 'Server Firestore credentials not configured' },
          { status: 503 }
        );
      }
      await restDeleteDoc(COLLECTIONS.PRODUCTS, productId, auth.authToken);
    }

    revalidateProductPaths();
    return NextResponse.json({ success: true, productId });
  } catch (err: any) {
    console.error('[api/admin/products DELETE] Error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to delete product' },
      { status: 500 }
    );
  }
}
