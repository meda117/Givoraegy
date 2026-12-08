// ============================================================
// GIVORA — FIREBASE ADMIN SDK (SERVER-SIDE ONLY)
// This file must NEVER be imported in client-side code.
// ============================================================
import { cert, getApps, getApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';

function parsePrivateKey(raw?: string): string | undefined {
  if (!raw) return undefined;
  let cleaned = raw.trim();
  // Strip accidental wrapping quotes pasted into Vercel env vars
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1);
  }
  return cleaned.replace(/\\r\\n/g, '\n').replace(/\\n/g, '\n').replace(/\r\n/g, '\n');
}

function getAdminApp() {
  if (getApps().length > 0) {
    return getApp();
  }

  let projectId = process.env.FIREBASE_ADMIN_PROJECT_ID?.trim();
  let clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL?.trim();
  let privateKey = parsePrivateKey(process.env.FIREBASE_ADMIN_PRIVATE_KEY);

  // Also support full JSON (or base64-encoded JSON) service account env var if provided
  if ((!projectId || !clientEmail || !privateKey) && process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
    let rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_KEY.trim();
    if (
      (rawJson.startsWith('"') && rawJson.endsWith('"')) ||
      (rawJson.startsWith("'") && rawJson.endsWith("'"))
    ) {
      rawJson = rawJson.slice(1, -1).trim();
    }
    if (!rawJson.startsWith('{')) {
      try {
        const decoded = Buffer.from(rawJson, 'base64').toString('utf8').trim();
        if (decoded.startsWith('{')) rawJson = decoded;
      } catch {}
    }
    try {
      const parsed = JSON.parse(rawJson);
      projectId = projectId || parsed.project_id;
      clientEmail = clientEmail || parsed.client_email;
      privateKey = privateKey || parsePrivateKey(parsed.private_key);
    } catch {
      // Handle pasted multi-line JSON where literal newlines appeared inside private_key
      try {
        const sanitized = rawJson.replace(/\r?\n/g, '\\n');
        const parsed = JSON.parse(sanitized);
        projectId = projectId || parsed.project_id;
        clientEmail = clientEmail || parsed.client_email;
        privateKey = privateKey || parsePrivateKey(parsed.private_key);
      } catch {
        // Ignore malformed JSON
      }
    }
  }

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      'Firebase Admin credentials are not configured. ' +
        'Please set FIREBASE_ADMIN_PROJECT_ID, FIREBASE_ADMIN_CLIENT_EMAIL, ' +
        'and FIREBASE_ADMIN_PRIVATE_KEY in your environment variables.'
    );
  }

  return initializeApp({
    credential: cert({ projectId, clientEmail, privateKey }),
    projectId,
  });
}

export const adminApp = getAdminApp();
export const adminAuth = getAuth(adminApp);
export const adminDb = getFirestore(adminApp);
export const adminMessaging = getMessaging(adminApp);
