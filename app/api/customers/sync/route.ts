import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS } from '@/lib/firebase/collections';

export const runtime = 'nodejs';

function normalizeUsername(raw?: string): string {
  if (!raw) return '';
  return raw.trim().toLowerCase().replace(/^@+/, '');
}

async function tryGetAdmin() {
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
    return { adminDb: mod.adminDb, adminAuth: mod.adminAuth };
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!idToken) {
      return NextResponse.json({ success: false, error: 'Missing auth token' }, { status: 401 });
    }

    const admin = await tryGetAdmin();
    if (!admin) {
      return NextResponse.json({ success: false, error: 'Admin SDK not configured' }, { status: 503 });
    }

    const decoded = await admin.adminAuth.verifyIdToken(idToken);
    const uid = decoded.uid;
    const body = await req.json();

    const firstName = String(body?.firstName || '').trim();
    const lastName = String(body?.lastName || '').trim();
    const displayName =
      String(body?.displayName || '').trim() ||
      `${firstName} ${lastName}`.trim() ||
      decoded.name ||
      'عميل جيفورا';
    const username = normalizeUsername(body?.username);
    const email = String(body?.email || decoded.email || '').trim().toLowerCase();
    const phone = String(body?.phone || '').trim();
    const whatsappNumber = String(body?.whatsappNumber || phone || '').trim();
    const photoURL = String(body?.photoURL || decoded.picture || '').trim();
    const authProvider = body?.authProvider === 'password' ? 'password' : 'google';
    const registeredFromApp = Boolean(body?.registeredFromApp);

    const nowIso = new Date().toISOString();

    // Reserve username atomically if provided
    if (username && username.length >= 3) {
      const unameRef = admin.adminDb.collection(COLLECTIONS.USERNAMES).doc(username);
      const existingUname = await unameRef.get();
      if (existingUname.exists && existingUname.data()?.uid !== uid) {
        return NextResponse.json(
          { success: false, error: 'اسم المستخدم مستخدم بالفعل، اختر اسماً آخر.' },
          { status: 409 }
        );
      }
      await unameRef.set(
        {
          uid,
          username,
          email,
          updatedAt: nowIso,
        },
        { merge: true }
      );
    }

    const custRef = admin.adminDb.collection(COLLECTIONS.CUSTOMERS).doc(uid);
    const existingSnap = await custRef.get();
    const existingData = existingSnap.exists ? existingSnap.data() || {} : {};

    const profilePayload: Record<string, any> = {
      uid,
      email: email || existingData.email || '',
      firstName: firstName || existingData.firstName || '',
      lastName: lastName || existingData.lastName || '',
      displayName: displayName || existingData.displayName || 'عميل جيفورا',
      name: displayName || existingData.name || 'عميل جيفورا',
      ...(username ? { username } : existingData.username ? { username: existingData.username } : {}),
      phone: phone || existingData.phone || '',
      whatsappNumber: whatsappNumber || existingData.whatsappNumber || phone || existingData.phone || '',
      photoURL: photoURL || existingData.photoURL || '',
      authProvider: existingData.authProvider || authProvider,
      registeredFromApp: Boolean(existingData.registeredFromApp) || registeredFromApp,
      usedApp: Boolean(existingData.usedApp) || Boolean(existingData.registeredFromApp) || registeredFromApp,
      savedAddresses: Array.isArray(existingData.savedAddresses) ? existingData.savedAddresses : [],
      ordersCount: typeof existingData.ordersCount === 'number' ? existingData.ordersCount : 0,
      totalSpent: typeof existingData.totalSpent === 'number' ? existingData.totalSpent : 0,
      createdAt: existingData.createdAt || nowIso,
      lastLoginAt: nowIso,
      lastActiveAt: nowIso,
      updatedAt: nowIso,
    };

    await custRef.set(profilePayload, { merge: true });
    await admin.adminDb
      .collection(COLLECTIONS.USERS)
      .doc(uid)
      .set(
        {
          uid,
          email: profilePayload.email,
          displayName: profilePayload.displayName,
          username: profilePayload.username || '',
          phone: profilePayload.phone,
          whatsappNumber: profilePayload.whatsappNumber,
          role: 'customer',
          updatedAt: nowIso,
        },
        { merge: true }
      );

    return NextResponse.json({ success: true, profile: profilePayload });
  } catch (err: any) {
    console.error('[API /customers/sync] Error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to sync customer profile' },
      { status: 500 }
    );
  }
}
