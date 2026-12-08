// ============================================================
// GIVORA — ZERO-DEPENDENCY GOOGLE FCM HTTP v1 + SERVICE ACCOUNT OAUTH2 CLIENT
// Uses ONLY Node.js built-in `crypto` + `fetch` (ZERO `firebase-admin` dependency!).
// Immune to Next.js 16 Turbopack external-module bundling bugs on Vercel.
// ============================================================
import crypto from 'crypto';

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

  // Decode Base64-encoded service account JSON cleanly
  if (!text.startsWith('{')) {
    try {
      const compact = text.replace(/\s+/g, '');
      const decoded = Buffer.from(compact, 'base64').toString('utf8').replace(/^\uFEFF/, '').trim();
      if (decoded.startsWith('{')) text = decoded;
    } catch {}
  }

  try {
    const parsed = JSON.parse(text);
    if (typeof parsed === 'string') {
      return JSON.parse(parsed.replace(/^\uFEFF/, '').trim());
    }
    return parsed;
  } catch {}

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

export interface ServiceAccountCreds {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

export function resolveGoogleServiceAccount(): {
  creds: ServiceAccountCreds | null;
  diagnostic: string;
} {
  const rawServiceAccount =
    process.env.FIREBASE_SERVICE_ACCOUNT_KEY ||
    process.env.FIREBASE_SERVICE_ACCOUNT ||
    process.env.GOOGLE_SERVICE_ACCOUNT_KEY;

  if (rawServiceAccount) {
    const parsed = parseServiceAccountEnv(rawServiceAccount);
    const projectId = parsed?.project_id?.trim();
    const clientEmail = parsed?.client_email?.trim();
    const privateKey = parsePrivateKey(parsed?.private_key);
    if (projectId && clientEmail && isValidPemKey(privateKey)) {
      return {
        creds: { projectId, clientEmail, privateKey: privateKey! },
        diagnostic: 'ok',
      };
    }

    // Fallback to individual vars if present
    const indProject = process.env.FIREBASE_ADMIN_PROJECT_ID?.trim();
    const indEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL?.trim();
    const indKey = parsePrivateKey(process.env.FIREBASE_ADMIN_PRIVATE_KEY);
    if (indProject && indEmail && isValidPemKey(indKey)) {
      return {
        creds: { projectId: indProject, clientEmail: indEmail, privateKey: indKey! },
        diagnostic: 'ok',
      };
    }

    const len = rawServiceAccount.trim().length;
    if (len < 100) {
      return { creds: null, diagnostic: `truncated_env(len=${len})` };
    }
    const missing = [
      !projectId ? 'project_id' : '',
      !clientEmail ? 'client_email' : '',
      !isValidPemKey(privateKey) ? 'private_key' : '',
    ].filter(Boolean);
    return { creds: null, diagnostic: `invalid_fields(${missing.join(',') || 'parse'},len=${len})` };
  }

  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL?.trim();
  const privateKey = parsePrivateKey(process.env.FIREBASE_ADMIN_PRIVATE_KEY);
  if (projectId && clientEmail && isValidPemKey(privateKey)) {
    return {
      creds: { projectId, clientEmail, privateKey: privateKey! },
      diagnostic: 'ok',
    };
  }

  return { creds: null, diagnostic: 'env_not_found' };
}

let cachedToken: { token: string; expiresAt: number; projectId: string } | null = null;

function base64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

/**
 * Mints (and caches for 50 min) a Google OAuth2 access token scoped for FCM HTTP v1 + Firestore REST.
 */
export async function getGoogleServiceAccessToken(): Promise<{
  accessToken: string;
  projectId: string;
} | null> {
  const { creds } = resolveGoogleServiceAccount();
  if (!creds) return null;

  if (cachedToken && cachedToken.projectId === creds.projectId && Date.now() < cachedToken.expiresAt) {
    return { accessToken: cachedToken.token, projectId: cachedToken.projectId };
  }

  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(
    JSON.stringify({
      iss: creds.clientEmail,
      scope: [
        'https://www.googleapis.com/auth/firebase.messaging',
        'https://www.googleapis.com/auth/datastore',
      ].join(' '),
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );

  const unsignedJwt = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsignedJwt);
  signer.end();
  const signature = base64Url(signer.sign(creds.privateKey));
  const assertion = `${unsignedJwt}.${signature}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
    cache: 'no-store',
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Google OAuth2 token error (${res.status}): ${errText.slice(0, 180)}`);
  }

  const json = await res.json();
  if (!json?.access_token) {
    throw new Error('Google OAuth2 response missing access_token');
  }

  cachedToken = {
    token: String(json.access_token),
    projectId: creds.projectId,
    expiresAt: Date.now() + Math.max(60, (Number(json.expires_in) || 3600) - 300) * 1000,
  };

  return { accessToken: cachedToken.token, projectId: cachedToken.projectId };
}

export interface FcmV1SendInput {
  token: string;
  title: string;
  body: string;
  image?: string;
  channelId: string;
  tag: string;
  data: Record<string, string>;
}

/**
 * Sends a single high-priority Android FCM HTTP v1 notification directly to Google's FCM API.
 */
export async function sendFcmV1Message(input: FcmV1SendInput): Promise<{
  ok: boolean;
  unregistered?: boolean;
  error?: string;
}> {
  const auth = await getGoogleServiceAccessToken();
  if (!auth) {
    return { ok: false, error: 'FCM service account not configured' };
  }

  const message: Record<string, any> = {
    token: input.token,
    notification: {
      title: input.title,
      body: input.body,
      ...(input.image ? { image: input.image } : {}),
    },
    android: {
      priority: 'HIGH',
      ttl: '86400s',
      notification: {
        channel_id: input.channelId,
        sound: 'default',
        default_vibrate_timings: true,
        color: '#09090B',
        tag: input.tag,
        ...(input.image ? { image: input.image } : {}),
      },
    },
    data: input.data,
  };

  const url = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(auth.projectId)}/messages:send`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${auth.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ message }),
    cache: 'no-store',
  });

  if (res.ok) {
    return { ok: true };
  }

  const errJson = await res.json().catch(() => null);
  const errObj = errJson?.error || {};
  const details: any[] = Array.isArray(errObj.details) ? errObj.details : [];
  const fcmErrCode =
    details.find((d) => d?.errorCode)?.errorCode ||
    errObj.status ||
    String(res.status);
  const errMsg = errObj.message || `HTTP ${res.status}`;

  const unregistered =
    fcmErrCode === 'UNREGISTERED' ||
    fcmErrCode === 'INVALID_ARGUMENT' && /registration token/i.test(errMsg);

  return {
    ok: false,
    unregistered,
    error: `FCM (${fcmErrCode}): ${errMsg}`,
  };
}
