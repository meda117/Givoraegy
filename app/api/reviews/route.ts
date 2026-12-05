import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { sendLuxuryPushNotification } from '@/lib/push/server';
import { extractBearerToken, restSetDoc } from '@/lib/firebase/server-firestore';

export const runtime = 'nodejs';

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

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const productId = String(body?.productId || '').trim();
    const productName = String(body?.productName || '').trim();
    const productSlug = String(body?.productSlug || productId).trim();
    const productImage = String(body?.productImage || '').trim();
    const customerName = String(body?.customerName || '').trim();
    const customerCity = String(body?.customerCity || '').trim();
    const customerPhone = String(body?.customerPhone || '').trim();
    const comment = String(body?.comment || '').trim();
    const rating = Math.min(5, Math.max(1, Math.round(Number(body?.rating) || 5)));

    if (!productId || !customerName || !comment) {
      return NextResponse.json(
        { success: false, error: 'Missing required review fields' },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const reviewDoc = {
      productId,
      productName: productName || 'منتج في جيفورا',
      productSlug,
      productImage,
      customerName,
      customerCity,
      customerPhone,
      rating,
      comment,
      body: comment,
      date: nowIso.split('T')[0],
      status: 'pending',
      showOnProductPage: false,
      showOnHomepage: false,
      createdAt: nowIso,
    };

    const adminDb = await tryGetAdminDb();
    let reviewId = `rev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    if (adminDb) {
      const ref = await adminDb.collection(COLLECTIONS.REVIEWS).add(reviewDoc);
      reviewId = ref.id;
    } else {
      const idToken = extractBearerToken(req);
      await restSetDoc(COLLECTIONS.REVIEWS, reviewId, reviewDoc, idToken, false);
    }

    // Send instant luxury push notification to ALL subscribed GIVORA Admin devices (supports multiple supervisors!)
    const starsText = '★'.repeat(rating) + '☆'.repeat(5 - rating);
    const snippet = comment.length > 90 ? `${comment.slice(0, 87)}...` : comment;

    // Await push delivery (with 4.5s guard) so Vercel Serverless never terminates before FCM/Apple delivers!
    await Promise.race([
      sendLuxuryPushNotification({
        type: 'custom',
        target: 'admins',
        title: `تقييم جديد (${rating}/5 ${starsText}) — GIVORA`,
        body: `${customerName} قيّم «${reviewDoc.productName}»: "${snippet}" • اضغط للمراجعة والنشر`,
        image: productImage || '',
        url: '/ar/admin/reviews',
        tag: `givora-admin-review-${reviewId}`,
        logToHistory: false,
      }).catch((err) => {
        console.warn('[API /reviews POST] Admin push warning:', err);
      }),
      new Promise((resolve) => setTimeout(resolve, 4500)),
    ]);

    return NextResponse.json({ success: true, reviewId });
  } catch (err: any) {
    console.error('[API /reviews POST] Error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to submit review' },
      { status: 500 }
    );
  }
}
