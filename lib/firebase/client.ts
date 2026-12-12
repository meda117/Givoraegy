// ============================================================
// GIVORA — FIREBASE CLIENT CONFIGURATION
// Complete Isolation between Customer Auth and Admin Auth
// High-performance Non-blocking Firestore (Zero eager Auth iframe)
// ============================================================
import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  type Auth,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

/**
 * Initializes Firebase Auth WITHOUT eager `browserPopupRedirectResolver` so browsers
 * NEVER download the 93 KiB `firebaseapp.com/__/auth/iframe.js` iframe on normal page loads.
 * Popup/redirect sign-in calls pass `browserPopupRedirectResolver` explicitly on click.
 */
function createLightweightAuth(firebaseApp: FirebaseApp): Auth {
  if (typeof window === 'undefined') {
    return getAuth(firebaseApp);
  }
  try {
    return initializeAuth(firebaseApp, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence],
    });
  } catch {
    return getAuth(firebaseApp);
  }
}

// 1. Default App & Dedicated Customer Auth (For public store & Google sign-in)
const app = getApps().find((a) => a.name === '[DEFAULT]') || initializeApp(firebaseConfig);
export const auth = createLightweightAuth(app);

// 2. Named Admin App & Dedicated Admin Auth (100% isolated from customer store session)
const adminApp =
  getApps().find((a) => a.name === 'givora-admin') ||
  initializeApp(firebaseConfig, 'givora-admin');
export const adminAuth = createLightweightAuth(adminApp);

// 3. High-performance non-blocking Firestore
export const db = getFirestore(app);
// Dedicated Firestore bound to the authenticated admin app so admin writes/deletes carry adminAuth credentials
export const adminClientDb = getFirestore(adminApp);

// Analytics — lazy loaded only when explicitly requested
export const getFirebaseAnalytics = async () => {
  if (typeof window === 'undefined') return null;
  const { getAnalytics, isSupported: isAnalyticsSupported } = await import('firebase/analytics');
  const supported = await isAnalyticsSupported();
  return supported ? getAnalytics(app) : null;
};

// FCM — lazy loaded only in browser when Push Notifications are actually activated
export const getFirebaseMessaging = async () => {
  if (typeof window === 'undefined') return null;
  const { getMessaging, isSupported } = await import('firebase/messaging');
  const supported = await isSupported();
  if (!supported) return null;
  return getMessaging(app);
};

export default app;
