'use client';
import { onAuthStateChanged, type Auth, type User } from 'firebase/auth';
import { adminAuth, auth } from './client';

function waitForAuthUser(firebaseAuth: Auth, timeoutMs = 2000): Promise<User | null> {
  if (firebaseAuth.currentUser) {
    return Promise.resolve(firebaseAuth.currentUser);
  }
  return new Promise<User | null>((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        unsub();
        resolve(firebaseAuth.currentUser);
      }
    }, timeoutMs);

    const unsub = onAuthStateChanged(firebaseAuth, (user) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        unsub();
        resolve(user);
      }
    });
  });
}

/**
 * Returns HTTP headers with the currently authenticated Admin's Firebase ID Token
 * (`Authorization: Bearer <idToken>`) so Next.js server routes can execute
 * authenticated Firestore REST operations as `isAdmin()` without Admin SDK keys.
 */
export async function getAdminAuthHeaders(
  extra: Record<string, string> = {}
): Promise<Record<string, string>> {
  const headers: Record<string, string> = { ...extra };
  try {
    const user = await waitForAuthUser(adminAuth);
    if (user) {
      const token = await user.getIdToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
  } catch {}
  return headers;
}

/**
 * Returns HTTP headers with the currently authenticated Customer's Firebase ID Token.
 */
export async function getCustomerAuthHeaders(
  extra: Record<string, string> = {}
): Promise<Record<string, string>> {
  const headers: Record<string, string> = { ...extra };
  try {
    const user = await waitForAuthUser(auth, 1200);
    if (user) {
      const token = await user.getIdToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
  } catch {}
  return headers;
}
