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
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1);
  }
  return cleaned.replace(/\\\\n/g, '\n').replace(/\\r\\n/g, '\n').replace(/\\n/g, '\n').replace(/\r\n/g, '\n');
}

function parseServiceAccountEnv(raw?: string): {
  project_id?: string;
  client_email?: string;
  private_key?: string;
} | null {
  if (!raw) return null;
  let text = raw.trim();

  // Strip wrapping quotes if pasted as a quoted string
  if (
    (text.startsWith('"') && text.endsWith('"')) ||
    (text.startsWith("'") && text.endsWith("'"))
  ) {
    try {
      const unquoted = JSON.parse(text);
      if (typeof unquoted === 'string') text = unquoted.trim();
      else if (unquoted && typeof unquoted === 'object') return unquoted;
    } catch {
      text = text.slice(1, -1).trim();
    }
  }

  // Support base64-encoded service account JSON
  if (!text.startsWith('{')) {
    try {
      const decoded = Buffer.from(text, 'base64').toString('utf8').trim();
      if (decoded.startsWith('{')) text = decoded;
    } catch {}
  }

  // 1. Standard JSON.parse
  try {
    const parsed = JSON.parse(text);
    if (typeof parsed === 'string') {
      return JSON.parse(parsed);
    }
    return parsed;
  } catch {}

  // 2. Regex fallback when literal newlines were pasted inside private_key in Vercel UI
  const projMatch = text.match(/"project_id"\s*:\s*"([^"]+)"/);
  const emailMatch = text.match(/"client_email"\s*:\s*"([^"]+)"/);
  const keyMatch = text.match(/"private_key"\s*:\s*"(-----BEGIN [\s\S]+?-----END [^-]+-----[\\rn\s]*)"/);
  if (projMatch || emailMatch || keyMatch) {
    return {
      project_id: projMatch?.[1],
      client_email: emailMatch?.[1],
      private_key: keyMatch?.[1],
    };
  }

  return null;
}

function getAdminApp() {
  if (getApps().length > 0) {
    return getApp();
  }

  let projectId = process.env.FIREBASE_ADMIN_PROJECT_ID?.trim();
  let clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL?.trim();
  let privateKey = parsePrivateKey(process.env.FIREBASE_ADMIN_PRIVATE_KEY);

  // Also support full JSON (or base64 JSON) service account env var if provided
  const rawServiceAccount =
    process.env.FIREBASE_SERVICE_ACCOUNT_KEY ||
    process.env.FIREBASE_SERVICE_ACCOUNT ||
    process.env.GOOGLE_SERVICE_ACCOUNT_KEY;

  if ((!projectId || !clientEmail || !privateKey) && rawServiceAccount) {
    const parsed = parseServiceAccountEnv(rawServiceAccount);
    if (parsed) {
      projectId = projectId || parsed.project_id?.trim();
      clientEmail = clientEmail || parsed.client_email?.trim();
      privateKey = privateKey || parsePrivateKey(parsed.private_key);
    }
  }

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      'Firebase Admin credentials are not configured. ' +
        'Please set FIREBASE_SERVICE_ACCOUNT_KEY (or FIREBASE_ADMIN_PROJECT_ID, FIREBASE_ADMIN_CLIENT_EMAIL, FIREBASE_ADMIN_PRIVATE_KEY).'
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
