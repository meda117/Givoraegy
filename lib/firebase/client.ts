// ============================================================
// GIVORA — FIREBASE CLIENT CONFIGURATION
// Complete Isolation between Customer Auth and Admin Auth
// High-performance Non-blocking Firestore
// ============================================================
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getMessaging, isSupported } from 'firebase/messaging';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

// 1. Default App & Dedicated Customer Auth (For public store & Google sign-in)
const app = getApps().find((a) => a.name === '[DEFAULT]') || initializeApp(firebaseConfig);
export const auth = getAuth(app);

// 2. Named Admin App & Dedicated Admin Auth (100% isolated from customer store session)
const adminApp =
  getApps().find((a) => a.name === 'givora-admin') ||
  initializeApp(firebaseConfig, 'givora-admin');
export const adminAuth = getAuth(adminApp);

// 3. High-performance non-blocking Firestore
export const db = getFirestore(app);
// Dedicated Firestore bound to the authenticated admin app so admin writes/deletes carry adminAuth credentials
export const adminClientDb = getFirestore(adminApp);

// Analytics — safe for Next.js browser SSR
export const getFirebaseAnalytics = async () => {
  if (typeof window === 'undefined') return null;
  const { getAnalytics, isSupported: isAnalyticsSupported } = await import('firebase/analytics');
  const supported = await isAnalyticsSupported();
  return supported ? getAnalytics(app) : null;
};

// FCM — only in browser environment
export const getFirebaseMessaging = async () => {
  if (typeof window === 'undefined') return null;
  const supported = await isSupported();
  if (!supported) return null;
  return getMessaging(app);
};

export default app;
