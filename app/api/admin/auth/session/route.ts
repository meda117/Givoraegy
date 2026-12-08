import { NextRequest, NextResponse } from 'next/server';
import { verifyFirebaseIdToken, setAdminSessionCookie } from '@/lib/firebase/admin-auth';
import { db } from '@/lib/firebase/client';
import { doc, getDoc } from 'firebase/firestore';
import type { AdminRole } from '@/types';

async function tryGetAdminSdk() {
  if (
    (!process.env.FIREBASE_ADMIN_PROJECT_ID ||
      !process.env.FIREBASE_ADMIN_CLIENT_EMAIL ||
      !process.env.FIREBASE_ADMIN_PRIVATE_KEY) &&
    !process.env.FIREBASE_SERVICE_ACCOUNT_KEY
  ) {
    return null;
  }
  try {
    return await import('@/lib/firebase/admin');
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { idToken } = body;

    if (!idToken || typeof idToken !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Missing or invalid Firebase ID token' },
        { status: 400 }
      );
    }

    // 1. Verify token directly with Google / Firebase
    const verifiedUser = await verifyFirebaseIdToken(idToken);
    if (!verifiedUser) {
      return NextResponse.json(
        { success: false, error: 'Firebase authentication failed or token is expired' },
        { status: 401 }
      );
    }

    const { uid, email } = verifiedUser;
    const initialAdminEmail = process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase();
    const adminSdk = await tryGetAdminSdk();

    // 2. Verify Administrator Authorization
    let role: AdminRole | null = null;
    let isSuperAdmin = false;

    if (initialAdminEmail && email.toLowerCase() === initialAdminEmail) {
      role = 'super_admin';
      isSuperAdmin = true;
    }

    // Check Firestore admin_users / admins document if not already verified
    if (!role) {
      try {
        if (adminSdk) {
          const snap = await adminSdk.adminDb.collection('admin_users').doc(uid).get();
          if (snap.exists && snap.data()?.isActive !== false) {
            role = (snap.data()?.role as AdminRole) || 'super_admin';
          } else {
            const legacySnap = await adminSdk.adminDb.collection('admins').doc(uid).get();
            if (legacySnap.exists && legacySnap.data()?.isActive !== false) {
              role = (legacySnap.data()?.role as AdminRole) || 'super_admin';
            }
          }
        } else {
          const adminDocSnap = await getDoc(doc(db, 'admin_users', uid));
          if (adminDocSnap.exists()) {
            const adminData = adminDocSnap.data();
            if (adminData.isActive !== false) {
              role = adminData.role || 'super_admin';
            }
          }
        }
      } catch (err) {
        console.warn('Firestore admin check fallback:', err);
      }
    }

    if (!role) {
      return NextResponse.json(
        {
          success: false,
          error: 'Access denied: This Firebase account is not authorized as an administrator.',
          code: 'UNAUTHORIZED_NOT_ADMIN',
          email,
        },
        { status: 403 }
      );
    }

    // Persist admin record & custom claims via Firebase Admin SDK so Firestore security rules isAdmin() ALWAYS succeeds
    if (adminSdk) {
      try {
        await adminSdk.adminDb.collection('admin_users').doc(uid).set(
          {
            uid,
            email,
            role,
            isActive: true,
            displayName: isSuperAdmin ? 'Super Admin' : email.split('@')[0],
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
        await adminSdk.adminAuth.setCustomUserClaims(uid, { role });
      } catch (sdkErr) {
        console.warn('Admin SDK sync warning (non-fatal):', sdkErr);
      }
    }

    // 3. Set secure HTTP-only stateless session cookie (30 days — supports unlimited concurrent supervisors on the same account)
    const sessionPayload = {
      uid,
      email,
      role,
      issuedAt: Date.now(),
      expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000,
    };

    await setAdminSessionCookie(sessionPayload);

    return NextResponse.json({
      success: true,
      user: {
        uid,
        email,
        role,
        isSuperAdmin,
      },
    });
  } catch (error: any) {
    console.error('Admin session error:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
