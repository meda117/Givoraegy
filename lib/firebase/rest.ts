// ============================================================
// GIVORA — FIRESTORE REST API CLIENT (SERVER-SAFE)
// Bypasses Firebase JS SDK module-instance mismatch in Next.js Server Components.
// Fast, zero-dependency, works on Node.js and Edge runtimes.
// ============================================================

import type { Product } from '@/types';

const PROJECT_ID = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'givora-11820';
const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

/**
 * Convert Firestore REST typed value object into standard JS primitive/object/array.
 */
export function parseFirestoreValue(v: any): any {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'object') return v;

  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;

  if ('mapValue' in v) {
    const fields = v.mapValue?.fields || {};
    const res: Record<string, any> = {};
    for (const key of Object.keys(fields)) {
      res[key] = parseFirestoreValue(fields[key]);
    }
    return res;
  }

  if ('arrayValue' in v) {
    const values = v.arrayValue?.values || [];
    return values.map(parseFirestoreValue);
  }

  return v;
}

/**
 * Parse a Firestore document JSON into a plain JavaScript Product object.
 */
export function parseFirestoreDocument(doc: any): Product | null {
  if (!doc || !doc.fields) return null;
  const idFromPath = doc.name ? doc.name.split('/').pop() : '';
  const parsed: Record<string, any> = { id: idFromPath };

  for (const key of Object.keys(doc.fields)) {
    parsed[key] = parseFirestoreValue(doc.fields[key]);
  }

  if (!parsed.id && idFromPath) parsed.id = idFromPath;
  return parsed as Product;
}

/**
 * Fetch a single product by direct document ID via Firestore REST API.
 */
export async function getProductByIdRest(id: string): Promise<Product | null> {
  try {
    const res = await fetch(`${FIRESTORE_BASE}/products/${encodeURIComponent(id)}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = await res.json();
    return parseFirestoreDocument(json);
  } catch (err) {
    console.error(`[Firestore REST] Error fetching product by ID (${id}):`, err);
    return null;
  }
}

/**
 * Fetch all published products from Firestore REST API.
 */
export async function getAllProductsRest(): Promise<Product[]> {
  try {
    const res = await fetch(`${FIRESTORE_BASE}/products?pageSize=100`, {
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const json = await res.json();
    const docs = json.documents || [];
    const products: Product[] = [];
    for (const d of docs) {
      const p = parseFirestoreDocument(d);
      if (p) products.push(p);
    }
    return products;
  } catch (err) {
    console.error('[Firestore REST] Error fetching all products:', err);
    return [];
  }
}

/**
 * Fetch a product by slug (Arabic or English) or by direct ID.
 * Performs direct document ID fetch first, then searches catalog list.
 */
export async function getProductBySlugRest(rawSlug: string): Promise<Product | null> {
  if (!rawSlug) return null;
  const decoded = decodeURIComponent(rawSlug).trim();

  // 1. Try direct ID lookup if slug matches document ID format
  const direct = await getProductByIdRest(decoded);
  if (direct) return direct;

  // 2. Fetch all products and match slug.ar, slug.en, or ID
  const allProducts = await getAllProductsRest();
  const lower = decoded.toLowerCase();

  for (const p of allProducts) {
    const slugAr = typeof p.slug === 'object' ? p.slug?.ar : p.slug;
    const slugEn = typeof p.slug === 'object' ? p.slug?.en : p.slug;
    const nameAr = typeof p.name === 'object' ? p.name?.ar : p.name;
    const nameEn = typeof p.name === 'object' ? p.name?.en : p.name;

    if (
      p.id === decoded ||
      p.id.toLowerCase() === lower ||
      slugAr === decoded ||
      slugEn === decoded ||
      (slugAr && slugAr.toLowerCase() === lower) ||
      (slugEn && slugEn.toLowerCase() === lower) ||
      (nameAr && nameAr.trim() === decoded) ||
      (nameEn && nameEn.toLowerCase() === lower)
    ) {
      return p;
    }
  }

  return null;
}

/**
 * Fetch related products for a given product.
 * Prioritizes admin-curated IDs, then category matches, product type, and popularity.
 */
export async function getRelatedProductsRest(
  currentProduct: Product,
  limit: number = 4
): Promise<Product[]> {
  try {
    const all = await getAllProductsRest();
    const otherProducts = all.filter((p) => p.id !== currentProduct.id);

    if (otherProducts.length === 0) return [];

    // Score and rank candidates
    const currentCats = currentProduct.categoryIds || [];
    const scored = otherProducts.map((p) => {
      let score = 0;
      const pCats = p.categoryIds || [];
      const hasSharedCategory = currentCats.length > 0 && pCats.some((id) => currentCats.includes(id));
      if (hasSharedCategory) score += 4;
      if (currentProduct.mainCategory && p.mainCategory === currentProduct.mainCategory) score += 2;
      if (currentProduct.type && p.type === currentProduct.type) score += 2;
      if (p.isBestSeller) score += 1;
      if (p.isNewArrival) score += 1;
      return { product: p, score };
    });

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit).map((s) => s.product);
  } catch (err) {
    console.error('[Firestore REST] Error fetching related products:', err);
    return [];
  }
}

