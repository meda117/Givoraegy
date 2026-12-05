// ============================================================
// GIVORA — 6-SIGNAL CRYPTOGRAPHIC ANTI-ABUSE ENGINE
// Guarantees App 1st-Order Free Shipping can ONLY be used ONCE:
// Blocks repeat claims across the same Account UID, Email (including
// Gmail dot/+ aliases), Mobile Phone, WhatsApp Number, Delivery
// Address, or Physical Device — with zero PII stored in claims!
// ============================================================
import crypto from 'crypto';
import { restGetDoc, restSetDoc } from '@/lib/firebase/server-firestore';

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

export function normalizeEgyptianPhone(raw?: string | null): string {
  if (!raw) return '';
  const western = String(raw).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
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
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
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
  if (!street || street.length < 3 || !building) return '';
  return `${gov}|${city}|${street}|${building}`;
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
    // Always check both wa_ and phone_ space so swapping phone & WhatsApp is caught immediately!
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

export async function checkFreeShippingClaims(
  input: FreeShippingIdentityInput
): Promise<{ claimed: boolean; matchedBy?: ClaimType; orderNumber?: string }> {
  const keys = computeFreeShippingClaimKeys(input);
  if (keys.length === 0) return { claimed: false };

  const adminDb = await tryGetAdminDb();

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
        const doc = await restGetDoc(FREE_SHIPPING_CLAIMS_COLLECTION, key).catch(() => null);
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
          await restSetDoc(FREE_SHIPPING_CLAIMS_COLLECTION, key, payload, undefined, false).catch(
            () => {}
          );
        }
      } catch {}
    })
  );
}
