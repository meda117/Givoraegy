import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { restGetDoc, restSetDoc } from '@/lib/firebase/server-firestore';

export const runtime = 'nodejs';

function normalizeUsername(raw?: string): string {
  if (!raw) return '';
  return raw.trim().toLowerCase().replace(/^@+/, '');
}

function decodeJwtPayload(token: string): { uid?: string; email?: string; name?: string; picture?: string } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = Buffer.from(base64, 'base64').toString('utf8');
    const parsed = JSON.parse(json);
    const uid = parsed.user_id || parsed.sub;
    if (!uid || typeof uid !== 'string') return null;
    return {
      uid,
      email: typeof parsed.email === 'string' ? parsed.email : '',
      name: typeof parsed.name === 'string' ? parsed.name : '',
      picture: typeof parsed.picture === 'string' ? parsed.picture : '',
    };
  } catch {
    return null;
  }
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

    const body = await req.json();
    const admin = await tryGetAdmin();

    let uid = '';
    let tokenEmail = '';
    let tokenName = '';
    let tokenPicture = '';

    if (admin) {
      const decoded = await admin.adminAuth.verifyIdToken(idToken);
      uid = decoded.uid;
      tokenEmail = decoded.email || '';
      tokenName = decoded.name || '';
      tokenPicture = decoded.picture || '';
    } else {
      // Firestore REST verifies the Firebase Auth JWT signature & rules (isOwner(uid)) server-side at Google!
      const claims = decodeJwtPayload(idToken);
      if (!claims?.uid) {
        return NextResponse.json({ success: false, error: 'Invalid auth token' }, { status: 401 });
      }
      uid = claims.uid;
      tokenEmail = claims.email || '';
      tokenName = claims.name || '';
      tokenPicture = claims.picture || '';
    }

    const firstName = String(body?.firstName || '').trim();
    const lastName = String(body?.lastName || '').trim();
    const displayName =
      String(body?.displayName || '').trim() ||
      `${firstName} ${lastName}`.trim() ||
      tokenName ||
      'عميل جيفورا';
    const username = normalizeUsername(body?.username);
    const email = String(body?.email || tokenEmail || '').trim().toLowerCase();
    const phone = String(body?.phone || '').trim();
    const whatsappNumber = String(body?.whatsappNumber || phone || '').trim();
    const photoURL = String(body?.photoURL || tokenPicture || '').trim();
    const authProvider = body?.authProvider === 'password' ? 'password' : 'google';
    const registeredFromApp = Boolean(body?.registeredFromApp);

    const nowIso = new Date().toISOString();

    if (admin) {
      if (username && username.length >= 3) {
        const unameRef = admin.adminDb.collection(COLLECTIONS.USERNAMES).doc(username);
        const existingUname = await unameRef.get();
        if (existingUname.exists && existingUname.data()?.uid !== uid) {
          return NextResponse.json(
            { success: false, error: 'اسم المستخدم مستخدم بالفعل، اختر اسماً آخر.' },
            { status: 409 }
          );
        }
        await unameRef.set({ uid, username, email, updatedAt: nowIso }, { merge: true });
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
    }

    // Zero-Admin-SDK fast path: run username & customer reads in parallel!
    const [existingUname, existingCustomerDoc] = await Promise.all([
      username && username.length >= 3
        ? restGetDoc(COLLECTIONS.USERNAMES, username, idToken).catch(() => null)
        : Promise.resolve(null),
      restGetDoc(COLLECTIONS.CUSTOMERS, uid, idToken).catch(() => null),
    ]);

    if (username && username.length >= 3 && existingUname && existingUname.uid && existingUname.uid !== uid) {
      return NextResponse.json(
        { success: false, error: 'اسم المستخدم مستخدم بالفعل، اختر اسماً آخر.' },
        { status: 409 }
      );
    }

    const existingData: Record<string, any> = existingCustomerDoc || {};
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

    await Promise.all([
      restSetDoc(COLLECTIONS.CUSTOMERS, uid, profilePayload, idToken, true),
      username && username.length >= 3
        ? restSetDoc(
            COLLECTIONS.USERNAMES,
            username,
            { uid, username, email, updatedAt: nowIso },
            idToken,
            false
          ).catch(() => {})
        : Promise.resolve(),
    ]);
    return NextResponse.json({ success: true, profile: profilePayload });
  } catch (err: any) {
    console.error('[API /customers/sync] Error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to sync customer profile' },
      { status: 500 }
    );
  }
}
