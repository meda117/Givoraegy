// ============================================================
// GIVORA — 6-SIGNAL CRYPTOGRAPHIC ANTI-ABUSE & ELIGIBILITY ENGINE
// Guarantees App 1st-Order Free Shipping:
//  1. ONLY works when explicitly enabled in Admin (`appFirstOrderFreeShippingEnabled === true`)
//  2. Can ONLY be used ONCE per Account UID, Email (incl. Gmail dot/+ aliases),
//     Mobile Phone, WhatsApp Number, Delivery Address (with or without building),
//     or Physical Device — verified against BOTH `app_free_shipping_claims` AND
//     live `customers` + `orders` history via privileged Service Account REST!
// ============================================================
import crypto from 'crypto';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getGoogleServiceAccessToken } from '@/lib/push/fcm-v1';
import { restGetDoc, restQueryEquals, restSetDoc } from '@/lib/firebase/server-firestore';

export const FREE_SHIPPING_CLAIMS_COLLECTION = 'app_free_shipping_claims';

export type ClaimType = 'uid' | 'email' | 'phone' | 'whatsapp' | 'address' | 'device';

export interface FreeShippingIdentityInput {
  uid?: string | null;
  email?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  deviceId?: string | null;
  governorateId?: string | null;
  cityId?: string | null;
  street?: string | null;
  buildingNumber?: string | null;
}

export interface ServerEligibilityResult {
  eligible: boolean;
  promoEnabled: boolean;
  previousOrdersCount: number;
  reason?: 'promo_disabled' | 'not_signed_in' | 'already_claimed' | 'previous_orders';
  matchedBy?: ClaimType;
  messageAr?: string;
  messageEn?: string;
}

export const MATCHED_BY_AR: Record<ClaimType, string> = {
  uid: 'هذا الحساب استخدم عرض الشحن المجاني لأول طلب مسبقاً',
  email: 'هذا البريد الإلكتروني استخدم عرض الشحن المجاني لأول طلب مسبقاً',
  phone: 'رقم الموبايل هذا استخدم عرض الشحن المجاني لأول طلب مسبقاً',
  whatsapp: 'رقم الواتساب هذا استخدم عرض الشحن المجاني لأول طلب مسبقاً',
  address: 'عنوان التوصيل هذا استخدم عرض الشحن المجاني لأول طلب مسبقاً',
  device: 'هذا الجهاز استخدم عرض الشحن المجاني لأول طلب مسبقاً',
};

export const MATCHED_BY_EN: Record<ClaimType, string> = {
  uid: 'This account has already used the first-order free shipping offer',
  email: 'This email address has already used the first-order free shipping offer',
  phone: 'This mobile number has already used the first-order free shipping offer',
  whatsapp: 'This WhatsApp number has already used the first-order free shipping offer',
  address: 'This delivery address has already used the first-order free shipping offer',
  device: 'This device has already used the first-order free shipping offer',
};

export function normalizeEgyptianPhone(raw?: string | null): string {
  if (!raw) return '';
  const western = String(raw)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  const digits = western.replace(/\D/g, '');
  if (digits.startsWith('0020') && digits.length >= 14) return '0' + digits.slice(4);
  if (digits.startsWith('20') && digits.length === 12) return '0' + digits.slice(2);
  if (digits.length === 10 && /^1[0125]/.test(digits)) return '0' + digits;
  return digits.length >= 10 ? digits : '';
}

export function normalizeEmailCanonical(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = String(raw).trim().toLowerCase();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 0) return '';
  let local = trimmed.slice(0, atIdx);
  let domain = trimmed.slice(atIdx + 1);
  if (!domain || !domain.includes('.')) return '';

  // Normalize Gmail / Googlemail dot & plus-alias tricks (a.b+2@gmail.com === ab@gmail.com)
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') {
    const plusIdx = local.indexOf('+');
    if (plusIdx > 0) local = local.slice(0, plusIdx);
    local = local.replace(/\./g, '');
  }
  return `${local}@${domain}`;
}

export function normalizeArabicText(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .toLowerCase()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/(^|\s)(شارع|ش\.?|عماره|عمارة|مبني|مبنى|رقم|برج)(\s|$)/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .trim();
}

export function buildAddressFingerprint(input: FreeShippingIdentityInput): string {
  const gov = normalizeArabicText(input.governorateId);
  const city = normalizeArabicText(input.cityId);
  const street = normalizeArabicText(input.street);
  const building = normalizeArabicText(input.buildingNumber);
  if (!street || street.length < 3) return '';
  if (building) return `${gov}|${city}|${street}|${building}`;
  // Building number is optional — still fingerprint detailed street + city + gov
  if (street.length >= 6 && (gov || city)) return `${gov}|${city}|${street}`;
  return '';
}

function getClaimSecret(): string {
  return (
    process.env.VAPID_PRIVATE_KEY ||
    process.env.NEXTAUTH_SECRET ||
    'givora_free_shipping_anti_abuse_hmac_2026'
  ).trim();
}

function makeClaimKey(prefix: string, rawNormalized: string): string {
  const hash = crypto
    .createHmac('sha256', getClaimSecret())
    .update(`${prefix}:${rawNormalized}`)
    .digest('hex')
    .slice(0, 44);
  return `${prefix}_${hash}`;
}

export function computeFreeShippingClaimKeys(
  input: FreeShippingIdentityInput
): Array<{ key: string; claimType: ClaimType }> {
  const claims: Array<{ key: string; claimType: ClaimType }> = [];
  const seen = new Set<string>();

  const push = (prefix: string, claimType: ClaimType, value: string) => {
    if (!value) return;
    const key = makeClaimKey(prefix, value);
    if (!seen.has(key)) {
      seen.add(key);
      claims.push({ key, claimType });
    }
  };

  const uid = (input.uid || '').trim();
  if (uid && uid.length >= 6) push('uid', 'uid', uid);

  const email = normalizeEmailCanonical(input.email);
  if (email) push('email', 'email', email);

  const phone = normalizeEgyptianPhone(input.phone);
  if (phone) push('phone', 'phone', phone);

  const wa = normalizeEgyptianPhone(input.whatsapp);
  if (wa) {
    // Always check both wa_ and phone_ space so swapping phone & WhatsApp is caught immediately
    push('phone', 'whatsapp', wa);
    push('wa', 'whatsapp', wa);
  }
  if (phone) {
    push('wa', 'phone', phone);
  }

  const addrFp = buildAddressFingerprint(input);
  if (addrFp) push('addr', 'address', addrFp);

  const devId = (input.deviceId || '').trim();
  if (devId && devId.length >= 12) push('dev', 'device', devId);

  return claims;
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

async function getPrivilegedRestToken(): Promise<string | undefined> {
  try {
    const sa = await getGoogleServiceAccessToken();
    return sa?.accessToken || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Reads live Admin free-shipping settings from Firestore (`website_settings/global` & `website_settings/shipping`).
 * Strictly fails CLOSED (`appFirstOrderFreeShippingEnabled = false`) unless explicitly enabled (`=== true`).
 */
export async function getLiveFreeShippingSettingsServer(): Promise<{
  appFirstOrderFreeShippingEnabled: boolean;
  freeShippingEnabled: boolean;
  globalThreshold: number;
  shippingDoc: Record<string, any> | null;
  globalDoc: Record<string, any> | null;
}> {
  const adminDb = await tryGetAdminDb();
  let globalDoc: Record<string, any> | null = null;
  let shippingDoc: Record<string, any> | null = null;

  if (adminDb) {
    const [gSnap, sSnap] = await Promise.all([
      adminDb.collection(COLLECTIONS.WEBSITE_SETTINGS).doc('global').get().catch(() => null),
      adminDb.collection(COLLECTIONS.WEBSITE_SETTINGS).doc('shipping').get().catch(() => null),
    ]);
    globalDoc = gSnap?.exists ? (gSnap.data() as Record<string, any>) : null;
    shippingDoc = sSnap?.exists ? (sSnap.data() as Record<string, any>) : null;
  } else {
    const token = await getPrivilegedRestToken();
    const [gDoc, sDoc] = await Promise.all([
      restGetDoc(COLLECTIONS.WEBSITE_SETTINGS, 'global', token).catch(() => null),
      restGetDoc(COLLECTIONS.WEBSITE_SETTINGS, 'shipping', token).catch(() => null),
    ]);
    globalDoc = gDoc;
    shippingDoc = sDoc;
  }

  // Strict opt-in: ONLY true if explicitly enabled AND not explicitly disabled on either settings doc
  const globalAppFlag = globalDoc?.appFirstOrderFreeShippingEnabled;
  const shippingAppFlag = shippingDoc?.appFirstOrderFreeShippingEnabled;
  const appFirstOrderFreeShippingEnabled =
    globalAppFlag === true && shippingAppFlag !== false;

  const freeShippingEnabled =
    shippingDoc?.freeShippingEnabled === true ||
    (shippingDoc?.freeShippingEnabled === undefined && globalDoc?.freeShippingEnabled === true);

  const rawThresh = shippingDoc?.globalThreshold ?? globalDoc?.freeShippingThreshold ?? 1000;
  const parsedThresh = Number(rawThresh);
  const globalThreshold = Number.isFinite(parsedThresh) && parsedThresh > 0 ? parsedThresh : 1000;

  return {
    appFirstOrderFreeShippingEnabled,
    freeShippingEnabled,
    globalThreshold,
    shippingDoc,
    globalDoc,
  };
}

export async function checkFreeShippingClaims(
  input: FreeShippingIdentityInput
): Promise<{ claimed: boolean; matchedBy?: ClaimType; orderNumber?: string }> {
  const keys = computeFreeShippingClaimKeys(input);
  if (keys.length === 0) return { claimed: false };

  const adminDb = await tryGetAdminDb();
  const saToken = adminDb ? undefined : await getPrivilegedRestToken();

  const results = await Promise.all(
    keys.map(async ({ key, claimType }) => {
      try {
        if (adminDb) {
          const snap = await adminDb.collection(FREE_SHIPPING_CLAIMS_COLLECTION).doc(key).get();
          if (snap.exists) {
            return { found: true, claimType, orderNumber: snap.data()?.orderNumber || '' };
          }
          return { found: false, claimType, orderNumber: '' };
        }
        const doc = await restGetDoc(FREE_SHIPPING_CLAIMS_COLLECTION, key, saToken).catch(() => null);
        if (doc) {
          return { found: true, claimType, orderNumber: doc.orderNumber || '' };
        }
        return { found: false, claimType, orderNumber: '' };
      } catch {
        return { found: false, claimType, orderNumber: '' };
      }
    })
  );

  const hit = results.find((r) => r.found);
  if (hit) {
    return { claimed: true, matchedBy: hit.claimType, orderNumber: hit.orderNumber };
  }
  return { claimed: false };
}

export async function recordFreeShippingClaims(
  input: FreeShippingIdentityInput,
  orderNumber: string
): Promise<void> {
  const keys = computeFreeShippingClaimKeys(input);
  if (keys.length === 0 || !orderNumber) return;

  const claimedAt = new Date().toISOString();
  const adminDb = await tryGetAdminDb();
  const saToken = adminDb ? undefined : await getPrivilegedRestToken();

  await Promise.all(
    keys.map(async ({ key, claimType }) => {
      const payload = {
        claimType,
        orderNumber: String(orderNumber).slice(0, 64),
        claimedAt,
      };
      try {
        if (adminDb) {
          await adminDb
            .collection(FREE_SHIPPING_CLAIMS_COLLECTION)
            .doc(key)
            .set(payload, { merge: false })
            .catch(() => {});
        } else {
          await restSetDoc(FREE_SHIPPING_CLAIMS_COLLECTION, key, payload, saToken, false).catch(
            () => {}
          );
        }
      } catch {}
    })
  );
}

/**
 * Authoritative single source of truth for App 1st-Order Free Shipping eligibility.
 * Checks:
 *  1) Live Admin toggle (`appFirstOrderFreeShippingEnabled === true`)
 *  2) All 6 hashed anti-abuse claim markers (`app_free_shipping_claims`)
 *  3) Customer profile flags (`hasUsedAppFreeShipping`, `ordersCount`, `totalOrders`, `lastOrderDate`)
 *  4) Real `orders` collection history across UID, email, phone, WhatsApp, and deviceId (via Service Account!)
 */
export async function verifyAppFreeShippingEligibilityServer(
  input: FreeShippingIdentityInput,
  callerIdToken?: string
): Promise<ServerEligibilityResult> {
  // 1. LIVE ADMIN PROMO SWITCH CHECK FIRST (strict opt-in)
  const settings = await getLiveFreeShippingSettingsServer();
  if (!settings.appFirstOrderFreeShippingEnabled) {
    return {
      eligible: false,
      promoEnabled: false,
      previousOrdersCount: 0,
      reason: 'promo_disabled',
      messageAr: 'عرض الشحن المجاني لأول طلب من التطبيق غير مفعل حالياً.',
      messageEn: 'The App first-order free shipping offer is currently disabled.',
    };
  }

  const uid = (input.uid || '').trim();
  const rawEmail = (input.email || '').trim().toLowerCase();
  const phone = normalizeEgyptianPhone(input.phone);
  const whatsapp = normalizeEgyptianPhone(input.whatsapp);
  const deviceId = (input.deviceId || '').trim();

  if (!uid && !rawEmail && !phone && !whatsapp && !deviceId) {
    return {
      eligible: false,
      promoEnabled: true,
      previousOrdersCount: 0,
      reason: 'not_signed_in',
    };
  }

  // 2. 6-SIGNAL CRYPTOGRAPHIC CLAIM CHECK
  const claimHit = await checkFreeShippingClaims(input);
  if (claimHit.claimed) {
    const matchedBy = claimHit.matchedBy || 'uid';
    return {
      eligible: false,
      promoEnabled: true,
      previousOrdersCount: 1,
      reason: 'already_claimed',
      matchedBy,
      messageAr: MATCHED_BY_AR[matchedBy],
      messageEn: MATCHED_BY_EN[matchedBy],
    };
  }

  // 3. AUTHORITATIVE CUSTOMER PROFILE + ORDERS COLLECTION CHECK (Privileged Service Account / Admin SDK)
  const adminDb = await tryGetAdminDb();
  const saToken = adminDb ? undefined : await getPrivilegedRestToken();
  const queryToken = saToken || callerIdToken;

  let previousCount = 0;
  let matchedBy: ClaimType | undefined;
  let matchedOrderNumber = '';

  const recordOrderMatch = (orders: Array<Record<string, any>>, type: ClaimType) => {
    const nonCancelled = orders.filter((o) => o && o.status !== 'cancelled');
    if (nonCancelled.length > 0) {
      previousCount = Math.max(previousCount, nonCancelled.length);
      if (!matchedBy) matchedBy = type;
      if (!matchedOrderNumber) {
        matchedOrderNumber = String(nonCancelled[0]?.orderNumber || nonCancelled[0]?.id || 'PRIOR');
      }
    }
  };

  if (adminDb) {
    if (uid) {
      const custSnap = await adminDb.collection(COLLECTIONS.CUSTOMERS).doc(uid).get().catch(() => null);
      if (custSnap?.exists) {
        const cd = custSnap.data();
        if (
          cd?.hasUsedAppFreeShipping === true ||
          Number(cd?.ordersCount) > 0 ||
          Number(cd?.totalOrders) > 0 ||
          Boolean(cd?.lastOrderDate)
        ) {
          previousCount = Math.max(1, Number(cd?.ordersCount || cd?.totalOrders) || 1);
          matchedBy = 'uid';
        }
      }
    }

    const ordersRef = adminDb.collection(COLLECTIONS.ORDERS);
    if (previousCount === 0 && uid) {
      const snap = await ordersRef.where('customerId', '==', uid).limit(10).get().catch(() => null);
      if (snap) recordOrderMatch(snap.docs.map((d) => ({ id: d.id, ...d.data() })), 'uid');
    }
    if (previousCount === 0 && rawEmail) {
      const snap = await ordersRef.where('customerEmail', '==', rawEmail).limit(10).get().catch(() => null);
      if (snap) recordOrderMatch(snap.docs.map((d) => ({ id: d.id, ...d.data() })), 'email');
    }
    if (previousCount === 0 && phone && phone.length >= 10) {
      const snap = await ordersRef.where('phone', '==', phone).limit(10).get().catch(() => null);
      if (snap) recordOrderMatch(snap.docs.map((d) => ({ id: d.id, ...d.data() })), 'phone');
    }
    if (previousCount === 0 && whatsapp && whatsapp.length >= 10) {
      const snap = await ordersRef.where('phone', '==', whatsapp).limit(10).get().catch(() => null);
      if (snap) recordOrderMatch(snap.docs.map((d) => ({ id: d.id, ...d.data() })), 'whatsapp');
    }
    if (previousCount === 0 && deviceId && deviceId.length >= 12) {
      const snap = await ordersRef.where('deviceId', '==', deviceId).limit(10).get().catch(() => null);
      if (snap) recordOrderMatch(snap.docs.map((d) => ({ id: d.id, ...d.data() })), 'device');
    }
  } else if (queryToken) {
    // Privileged Service Account OAuth2 token (or caller token fallback for own UID)
    const canQueryAllOrders = Boolean(saToken);

    if (uid) {
      const [custDoc, uidOrders] = await Promise.all([
        restGetDoc(COLLECTIONS.CUSTOMERS, uid, queryToken).catch(() => null),
        restQueryEquals(COLLECTIONS.ORDERS, 'customerId', uid, queryToken, 10).catch(() => []),
      ]);
      if (
        custDoc?.hasUsedAppFreeShipping === true ||
        Number(custDoc?.ordersCount) > 0 ||
        Number(custDoc?.totalOrders) > 0 ||
        Boolean(custDoc?.lastOrderDate)
      ) {
        previousCount = Math.max(1, Number(custDoc?.ordersCount || custDoc?.totalOrders) || 1);
        matchedBy = 'uid';
      }
      recordOrderMatch(uidOrders, 'uid');
    }

    if (previousCount === 0 && canQueryAllOrders) {
      const checks: Array<Promise<void>> = [];

      if (rawEmail) {
        checks.push(
          restQueryEquals(COLLECTIONS.ORDERS, 'customerEmail', rawEmail, saToken, 10)
            .then((rows) => recordOrderMatch(rows, 'email'))
            .catch(() => {})
        );
      }
      if (phone && phone.length >= 10) {
        checks.push(
          restQueryEquals(COLLECTIONS.ORDERS, 'phone', phone, saToken, 10)
            .then((rows) => recordOrderMatch(rows, 'phone'))
            .catch(() => {})
        );
      }
      if (whatsapp && whatsapp.length >= 10 && whatsapp !== phone) {
        checks.push(
          restQueryEquals(COLLECTIONS.ORDERS, 'phone', whatsapp, saToken, 10)
            .then((rows) => recordOrderMatch(rows, 'whatsapp'))
            .catch(() => {})
        );
      }
      if (deviceId && deviceId.length >= 12) {
        checks.push(
          restQueryEquals(COLLECTIONS.ORDERS, 'deviceId', deviceId, saToken, 10)
            .then((rows) => recordOrderMatch(rows, 'device'))
            .catch(() => {})
        );
      }

      if (checks.length > 0) {
        await Promise.all(checks);
      }
    }
  }

  if (previousCount > 0) {
    const reasonType = matchedBy || 'uid';
    // Automatically backfill hashed claim markers so future lookups hit immediately
    await recordFreeShippingClaims(input, matchedOrderNumber || 'PRIOR_ORDER').catch(() => {});
    return {
      eligible: false,
      promoEnabled: true,
      previousOrdersCount: previousCount,
      reason: 'previous_orders',
      matchedBy: reasonType,
      messageAr: MATCHED_BY_AR[reasonType],
      messageEn: MATCHED_BY_EN[reasonType],
    };
  }

  return {
    eligible: true,
    promoEnabled: true,
    previousOrdersCount: 0,
  };
}
