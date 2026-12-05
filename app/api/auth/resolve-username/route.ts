import { NextRequest, NextResponse } from 'next/server';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { restGetDoc } from '@/lib/firebase/server-firestore';

export const runtime = 'nodejs';

function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase().replace(/^@+/, '');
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

// Check username availability: GET /api/auth/resolve-username?check=ahmed_ali
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const raw = searchParams.get('check') || '';
    const username = normalizeUsername(raw);

    if (!username || username.length < 3 || !/^[a-z0-9._-]+$/.test(username)) {
      return NextResponse.json({ available: false, reason: 'invalid_format' });
    }

    const adminDb = await tryGetAdminDb();
    if (adminDb) {
      const directSnap = await adminDb.collection(COLLECTIONS.USERNAMES).doc(username).get();
      if (directSnap.exists) {
        return NextResponse.json({ available: false });
      }
      const custSnap = await adminDb
        .collection(COLLECTIONS.CUSTOMERS)
        .where('username', '==', username)
        .limit(1)
        .get();
      return NextResponse.json({ available: custSnap.empty });
    }

    // Zero-Admin-SDK fallback via Firestore REST single-doc GET on usernames/{username}
    const existing = await restGetDoc(COLLECTIONS.USERNAMES, username).catch(() => null);
    return NextResponse.json({ available: !existing });
  } catch (err) {
    console.error('[API /auth/resolve-username GET] Error:', err);
    return NextResponse.json({ available: true });
  }
}

// Resolve username -> email for sign-in: POST { identifier: 'ahmed_ali' }
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawIdentifier = String(body?.identifier || '').trim();
    if (!rawIdentifier) {
      return NextResponse.json({ found: false, error: 'Missing identifier' }, { status: 400 });
    }

    // If it already looks like an email, return directly
    if (rawIdentifier.includes('@') && rawIdentifier.includes('.')) {
      return NextResponse.json({ found: true, email: rawIdentifier.toLowerCase() });
    }

    const username = normalizeUsername(rawIdentifier);
    const adminDb = await tryGetAdminDb();

    if (adminDb) {
      const uSnap = await adminDb.collection(COLLECTIONS.USERNAMES).doc(username).get();
      if (uSnap.exists && uSnap.data()?.email) {
        return NextResponse.json({ found: true, email: String(uSnap.data()!.email).toLowerCase() });
      }

      const cSnap = await adminDb
        .collection(COLLECTIONS.CUSTOMERS)
        .where('username', '==', username)
        .limit(1)
        .get();

      if (!cSnap.empty && cSnap.docs[0].data()?.email) {
        return NextResponse.json({
          found: true,
          email: String(cSnap.docs[0].data().email).toLowerCase(),
        });
      }

      return NextResponse.json({ found: false, error: 'Username not found' }, { status: 404 });
    }

    // Zero-Admin-SDK fallback via Firestore REST single-doc GET on usernames/{username}
    const uDoc = await restGetDoc(COLLECTIONS.USERNAMES, username).catch(() => null);
    if (uDoc?.email) {
      return NextResponse.json({ found: true, email: String(uDoc.email).toLowerCase() });
    }

    return NextResponse.json({ found: false, error: 'Username not found' }, { status: 404 });
  } catch (err: any) {
    console.error('[API /auth/resolve-username POST] Error:', err);
    return NextResponse.json({ found: false, error: 'Lookup failed' }, { status: 500 });
  }
}
