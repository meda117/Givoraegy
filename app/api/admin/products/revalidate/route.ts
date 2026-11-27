import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getAdminSession } from '@/lib/firebase/admin-auth';
import { clearProductsRestCache } from '@/lib/firebase/rest';

export const runtime = 'nodejs';

/**
 * POST /api/admin/products/revalidate
 * Purges server-side REST catalog cache and revalidates Next.js storefront routes
 * immediately after an admin creates, updates, toggles, or deletes a product.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const productId = typeof body?.productId === 'string' ? body.productId : '';
    const slugAr = typeof body?.slugAr === 'string' ? body.slugAr : '';
    const slugEn = typeof body?.slugEn === 'string' ? body.slugEn : '';

    // 1. Purge in-memory Firestore REST catalog cache
    clearProductsRestCache();

    // 2. Revalidate Next.js storefront routes
    const pathsToRevalidate = [
      '/',
      '/ar',
      '/en',
      '/ar/gift-boxes',
      '/en/gift-boxes',
      '/ar/trending-gifts',
      '/en/trending-gifts',
      '/ar/search',
      '/en/search',
    ];

    if (productId) {
      pathsToRevalidate.push(`/ar/products/${encodeURIComponent(productId)}`);
      pathsToRevalidate.push(`/en/products/${encodeURIComponent(productId)}`);
    }
    if (slugAr) {
      pathsToRevalidate.push(`/ar/products/${encodeURIComponent(slugAr)}`);
    }
    if (slugEn) {
      pathsToRevalidate.push(`/en/products/${encodeURIComponent(slugEn)}`);
    }

    for (const p of pathsToRevalidate) {
      try {
        revalidatePath(p);
      } catch (_) {}
    }

    return NextResponse.json({ success: true, revalidated: pathsToRevalidate.length });
  } catch (err) {
    console.error('Product revalidation error:', err);
    return NextResponse.json({ success: false, error: 'Revalidation failed' }, { status: 500 });
  }
}

/**
 * DELETE /api/admin/products/revalidate
 * Server-side fallback to delete a product document directly via Firebase Admin SDK
 * or authenticated Firestore REST API, then purge all caches.
 */
export async function DELETE(request: NextRequest) {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const productId = typeof body?.productId === 'string' ? body.productId.trim() : '';
    const idToken = typeof body?.idToken === 'string' ? body.idToken.trim() : '';

    if (!productId) {
      return NextResponse.json({ success: false, error: 'Missing productId' }, { status: 400 });
    }

    let deleted = false;
    let lastError = '';

    // Attempt 1: Firebase Admin SDK (if service account env vars are configured)
    if (
      process.env.FIREBASE_ADMIN_PROJECT_ID &&
      process.env.FIREBASE_ADMIN_CLIENT_EMAIL &&
      process.env.FIREBASE_ADMIN_PRIVATE_KEY
    ) {
      try {
        const { adminDb } = await import('@/lib/firebase/admin');
        await adminDb.collection('products').doc(productId).delete();
        deleted = true;
      } catch (adminErr: any) {
        lastError = adminErr?.message || 'Admin SDK delete failed';
      }
    }

    // Attempt 2: Firestore REST API DELETE with admin's Firebase ID token
    if (!deleted && idToken) {
      try {
        const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'givora-11820';
        const restUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/products/${encodeURIComponent(productId)}`;
        const res = await fetch(restUrl, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${idToken}`,
          },
        });
        if (res.ok || res.status === 404) {
          deleted = true;
        } else {
          const errJson = await res.json().catch(() => ({}));
          lastError = errJson?.error?.message || `REST delete HTTP ${res.status}`;
        }
      } catch (restErr: any) {
        lastError = restErr?.message || 'REST delete failed';
      }
    }

    if (!deleted) {
      return NextResponse.json(
        { success: false, error: lastError || 'Could not delete product on server' },
        { status: 500 }
      );
    }

    clearProductsRestCache();
    for (const p of ['/ar', '/en', '/ar/gift-boxes', '/en/gift-boxes', '/ar/trending-gifts', '/en/trending-gifts', `/ar/products/${encodeURIComponent(productId)}`, `/en/products/${encodeURIComponent(productId)}`]) {
      try {
        revalidatePath(p);
      } catch (_) {}
    }

    return NextResponse.json({ success: true, deletedId: productId });
  } catch (err: any) {
    console.error('Server product delete error:', err);
    return NextResponse.json({ success: false, error: err?.message || 'Delete failed' }, { status: 500 });
  }
}
