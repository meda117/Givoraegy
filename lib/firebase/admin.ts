// ============================================================
// GIVORA — FIREBASE ADMIN SDK (SERVER-SIDE ONLY)
// This file must NEVER be imported in client-side code.
// ============================================================
import { cert, getApps, getApp, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getMessaging, type Messaging } from 'firebase-admin/messaging';

function parsePrivateKey(raw?: string): string | undefined {
  if (!raw) return undefined;
  let cleaned = raw.replace(/^\uFEFF/, '').trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1);
  }
  const normalized = cleaned
    .replace(/\\\\n/g, '\n')
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r\n/g, '\n')
    .trim();
  return normalized || undefined;
}

function isValidPemKey(key?: string): boolean {
  return Boolean(key && key.includes('-----BEGIN') && key.includes('-----END') && key.length > 200);
}

function parseServiceAccountEnv(raw?: string): {
  project_id?: string;
  client_email?: string;
  private_key?: string;
} | null {
  if (!raw) return null;
  let text = raw.replace(/^\uFEFF/, '').trim();
  if (!text) return null;

  // Strip wrapping quotes if pasted as a quoted string
  if (
    (text.startsWith('"') && text.endsWith('"')) ||
    (text.startsWith("'") && text.endsWith("'"))
  ) {
    try {
      const unquoted = JSON.parse(text);
      if (typeof unquoted === 'string') text = unquoted.replace(/^\uFEFF/, '').trim();
      else if (unquoted && typeof unquoted === 'object') return unquoted;
    } catch {
      text = text.slice(1, -1).replace(/^\uFEFF/, '').trim();
    }
  }

  // Support base64-encoded service account JSON (strip any accidental whitespace/newlines in base64)
  if (!text.startsWith('{')) {
    try {
      const compact = text.replace(/\s+/g, '');
      const decoded = Buffer.from(compact, 'base64').toString('utf8').replace(/^\uFEFF/, '').trim();
      if (decoded.startsWith('{')) text = decoded;
    } catch {}
  }

  // 1. Standard JSON.parse
  try {
    const parsed = JSON.parse(text);
    if (typeof parsed === 'string') {
      return JSON.parse(parsed.replace(/^\uFEFF/, '').trim());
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

export function resolveFirebaseAdminCredentials(): {
  projectId?: string;
  clientEmail?: string;
  privateKey?: string;
  diagnostic: string;
} {
  // 1. Prefer full FIREBASE_SERVICE_ACCOUNT_KEY first (never let stale/broken individual vars block it!)
  const rawServiceAccount =
    process.env.FIREBASE_SERVICE_ACCOUNT_KEY ||
    process.env.FIREBASE_SERVICE_ACCOUNT ||
    process.env.GOOGLE_SERVICE_ACCOUNT_KEY;

  if (rawServiceAccount) {
    const parsed = parseServiceAccountEnv(rawServiceAccount);
    const saProject = parsed?.project_id?.trim();
    const saEmail = parsed?.client_email?.trim();
    const saKey = parsePrivateKey(parsed?.private_key);
    if (saProject && saEmail && isValidPemKey(saKey)) {
      return {
        projectId: saProject,
        clientEmail: saEmail,
        privateKey: saKey,
        diagnostic: 'ok:service_account_json',
      };
    }
    const len = rawServiceAccount.trim().length;
    if (len < 100) {
      // Fall through to individual vars, but remember diagnostic
      const indProject = process.env.FIREBASE_ADMIN_PROJECT_ID?.trim();
      const indEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL?.trim();
      const indKey = parsePrivateKey(process.env.FIREBASE_ADMIN_PRIVATE_KEY);
      if (indProject && indEmail && isValidPemKey(indKey)) {
        return { projectId: indProject, clientEmail: indEmail, privateKey: indKey, diagnostic: 'ok:individual_vars' };
      }
      return { diagnostic: `truncated_env(len=${len})` };
    }
    const missingParts = [
      !saProject ? 'project_id' : '',
      !saEmail ? 'client_email' : '',
      !isValidPemKey(saKey) ? 'private_key' : '',
    ].filter(Boolean);
    return { diagnostic: `invalid_json_fields(${missingParts.join(',') || 'parse_failed'},len=${len})` };
  }

  // 2. Fallback to individual FIREBASE_ADMIN_* vars
  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL?.trim();
  const privateKey = parsePrivateKey(process.env.FIREBASE_ADMIN_PRIVATE_KEY);
  if (projectId && clientEmail && isValidPemKey(privateKey)) {
    return { projectId, clientEmail, privateKey, diagnostic: 'ok:individual_vars' };
  }

  return { diagnostic: 'env_not_found' };
}

let cachedInitError: string | null = null;

function initAdminAppSafe(): App | null {
  if (getApps().length > 0) {
    return getApp();
  }

  const creds = resolveFirebaseAdminCredentials();
  if (!creds.projectId || !creds.clientEmail || !creds.privateKey) {
    cachedInitError = creds.diagnostic;
    return null;
  }

  try {
    cachedInitError = null;
    return initializeApp({
      credential: cert({
        projectId: creds.projectId,
        clientEmail: creds.clientEmail,
        privateKey: creds.privateKey,
      }),
      projectId: creds.projectId,
    });
  } catch (err: any) {
    cachedInitError = `init_failed:${String(err?.message || err).slice(0, 120)}`;
    console.error('[Firebase Admin] initializeApp failed:', err?.message || err);
    return null;
  }
}

export function getFirebaseAdminSafe(): {
  app: App | null;
  adminAuth: Auth | null;
  adminDb: Firestore | null;
  adminMessaging: Messaging | null;
  diagnostic: string;
} {
  const app = initAdminAppSafe();
  if (!app) {
    return {
      app: null,
      adminAuth: null,
      adminDb: null,
      adminMessaging: null,
      diagnostic: cachedInitError || 'env_not_found',
    };
  }
  return {
    app,
    adminAuth: getAuth(app),
    adminDb: getFirestore(app),
    adminMessaging: getMessaging(app),
    diagnostic: 'ok',
  };
}

// Legacy named exports kept compatible for existing routes (lazy-safe getter)
function getRequiredAdminApp(): App {
  const app = initAdminAppSafe();
  if (!app) {
    throw new Error(`Firebase Admin not configured (${cachedInitError || 'env_not_found'})`);
  }
  return app;
}

export const adminApp: App = new Proxy({} as App, {
  get(_t, prop) {
    const app = getRequiredAdminApp();
    const v = (app as any)[prop];
    return typeof v === 'function' ? v.bind(app) : v;
  },
});

export const adminAuth: Auth = new Proxy({} as Auth, {
  get(_t, prop) {
    const a = getAuth(getRequiredAdminApp());
    const v = (a as any)[prop];
    return typeof v === 'function' ? v.bind(a) : v;
  },
});

export const adminDb: Firestore = new Proxy({} as Firestore, {
  get(_t, prop) {
    const d = getFirestore(getRequiredAdminApp());
    const v = (d as any)[prop];
    return typeof v === 'function' ? v.bind(d) : v;
  },
});

export const adminMessaging: Messaging = new Proxy({} as Messaging, {
  get(_t, prop) {
    const m = getMessaging(getRequiredAdminApp());
    const v = (m as any)[prop];
    return typeof v === 'function' ? v.bind(m) : v;
  },
});
