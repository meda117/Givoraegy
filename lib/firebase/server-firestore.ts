// ============================================================
// GIVORA — SERVER-SIDE FIRESTORE REST API HELPER
// Enables authenticated server API routes (push, orders, customers,
// reviews, usernames) to work reliably on Vercel even when Firebase
// Admin SDK service-account env vars are not configured, by passing
// the caller's verified Firebase Auth ID token directly to Firestore.
// ============================================================

const PROJECT_ID =
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
  process.env.FIREBASE_ADMIN_PROJECT_ID ||
  'givora-11820';

const BASE_URL = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
const COMMIT_URL = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents:commit`;
const RUN_QUERY_URL = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents:runQuery`;
const DOC_PREFIX = `projects/${PROJECT_ID}/databases/(default)/documents`;

export function extractBearerToken(req?: { headers: { get(name: string): string | null } } | null): string | undefined {
  if (!req) return undefined;
  const auth = req.headers.get('authorization') || req.headers.get('Authorization') || '';
  if (auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    return token || undefined;
  }
  return undefined;
}

function buildHeaders(idToken?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }
  return headers;
}

export function toFirestoreValue(val: any): Record<string, any> {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (typeof val === 'number') {
    if (Number.isInteger(val) && Number.isSafeInteger(val)) {
      return { integerValue: String(val) };
    }
    return { doubleValue: val };
  }
  if (typeof val === 'string') {
    return { stringValue: val };
  }
  if (val instanceof Date) {
    return { timestampValue: val.toISOString() };
  }
  if (Array.isArray(val)) {
    const mapped = val.filter((item) => item !== undefined).map((item) => toFirestoreValue(item));
    return {
      arrayValue: mapped.length > 0 ? { values: mapped } : {},
    };
  }
  if (typeof val === 'object') {
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) {
        fields[k] = toFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

export function toFirestoreFields(obj: Record<string, any>): Record<string, any> {
  const fields: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      fields[k] = toFirestoreValue(v);
    }
  }
  return fields;
}

export function fromFirestoreValue(val: any): any {
  if (!val || typeof val !== 'object') return null;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('stringValue' in val) return String(val.stringValue);
  if ('timestampValue' in val) return String(val.timestampValue);
  if ('arrayValue' in val) {
    const values = val.arrayValue?.values;
    return Array.isArray(values) ? values.map((v: any) => fromFirestoreValue(v)) : [];
  }
  if ('mapValue' in val) {
    const out: Record<string, any> = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return null;
}

export function parseRestDocument(doc: any): { id: string; [key: string]: any } {
  const name: string = doc?.name || '';
  const id = name.split('/').pop() || '';
  const out: Record<string, any> = { id };
  const fields = doc?.fields || {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = fromFirestoreValue(v);
  }
  return out as { id: string; [key: string]: any };
}

export async function restGetDoc(
  collectionPath: string,
  docId: string,
  idToken?: string
): Promise<({ id: string; [key: string]: any }) | null> {
  const url = `${BASE_URL}/${collectionPath}/${encodeURIComponent(docId)}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: buildHeaders(idToken),
    cache: 'no-store',
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Firestore REST GET ${collectionPath}/${docId} failed (${res.status}): ${text.slice(0, 200)}`);
  }
  const json = await res.json();
  return parseRestDocument(json);
}

export async function restSetDoc(
  collectionPath: string,
  docId: string,
  data: Record<string, any>,
  idToken?: string,
  merge = false
): Promise<{ id: string; [key: string]: any }> {
  const fields = toFirestoreFields(data);
  const params = new URLSearchParams();
  if (merge) {
    for (const key of Object.keys(fields)) {
      params.append('updateMask.fieldPaths', key);
    }
  }
  const qs = params.toString() ? `?${params.toString()}` : '';
  const url = `${BASE_URL}/${collectionPath}/${encodeURIComponent(docId)}${qs}`;

  const res = await fetch(url, {
    method: 'PATCH',
    headers: buildHeaders(idToken),
    body: JSON.stringify({ fields }),
    cache: 'no-store',
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Firestore REST SET ${collectionPath}/${docId} failed (${res.status}): ${text.slice(0, 240)}`);
  }
  const json = await res.json();
  return parseRestDocument(json);
}

export async function restDeleteDoc(
  collectionPath: string,
  docId: string,
  idToken?: string
): Promise<void> {
  const url = `${BASE_URL}/${collectionPath}/${encodeURIComponent(docId)}`;
  const res = await fetch(url, {
    method: 'DELETE',
    headers: buildHeaders(idToken),
    cache: 'no-store',
  });
  if (res.status === 404) return;
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Firestore REST DELETE ${collectionPath}/${docId} failed (${res.status}): ${text.slice(0, 200)}`);
  }
}

export async function restListCollection(
  collectionPath: string,
  idToken?: string,
  pageSize = 300
): Promise<Array<{ id: string; [key: string]: any }>> {
  const docs: Array<{ id: string; [key: string]: any }> = [];
  let pageToken = '';

  for (let page = 0; page < 10; page++) {
    const params = new URLSearchParams({ pageSize: String(pageSize) });
    if (pageToken) params.set('pageToken', pageToken);
    const url = `${BASE_URL}/${collectionPath}?${params.toString()}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: buildHeaders(idToken),
      cache: 'no-store',
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Firestore REST LIST ${collectionPath} failed (${res.status}): ${text.slice(0, 240)}`);
    }
    const json = await res.json();
    if (Array.isArray(json.documents)) {
      for (const d of json.documents) {
        docs.push(parseRestDocument(d));
      }
    }
    if (!json.nextPageToken) break;
    pageToken = json.nextPageToken;
  }

  return docs;
}

export async function restIncrementNotificationClick(
  collectionPath: string,
  campaignId: string
): Promise<boolean> {
  const docName = `${DOC_PREFIX}/${collectionPath}/${encodeURIComponent(campaignId)}`;
  const nowIso = new Date().toISOString();

  const res = await fetch(COMMIT_URL, {
    method: 'POST',
    headers: buildHeaders(),
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: docName,
            fields: {
              lastClickedAt: { stringValue: nowIso },
            },
          },
          updateMask: {
            fieldPaths: ['lastClickedAt'],
          },
          updateTransforms: [
            {
              fieldPath: 'clickedCount',
              increment: { integerValue: '1' },
            },
          ],
          currentDocument: {
            exists: true,
          },
        },
      ],
    }),
    cache: 'no-store',
  });

  return res.ok;
}

export async function restQueryEquals(
  collectionId: string,
  fieldPath: string,
  value: string,
  idToken?: string,
  limit = 10
): Promise<Array<{ id: string; [key: string]: any }>> {
  const res = await fetch(RUN_QUERY_URL, {
    method: 'POST',
    headers: buildHeaders(idToken),
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId }],
        where: {
          fieldFilter: {
            field: { fieldPath },
            op: 'EQUAL',
            value: { stringValue: value },
          },
        },
        limit,
      },
    }),
    cache: 'no-store',
  });
  if (!res.ok) return [];
  const rows = await res.json().catch(() => []);
  if (!Array.isArray(rows)) return [];
  const results: Array<{ id: string; [key: string]: any }> = [];
  for (const row of rows) {
    if (row?.document) {
      results.push(parseRestDocument(row.document));
    }
  }
  return results;
}
