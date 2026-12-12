// ============================================================
// GIVORA — FIRESTORE REST API CLIENT (SERVER-SAFE)
// Bypasses Firebase JS SDK module-instance mismatch in Next.js Server Components.
// Fast, zero-dependency, works on Node.js and Edge runtimes.
// ============================================================

import { cache } from 'react';
import { extractShortCode } from '@/lib/utils/short-slug';
import type { Product } from '@/types';

const PROJECT_ID = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'givora-11820';
const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

// Always live — zero stale in-memory cache
export function clearProductsRestCache(): void {
  // No-op kept for API compatibility
}

/**
 * Fetch any document from `website_settings` with short 30s revalidation + React request deduplication.
 */
export const getWebsiteSettingRest = cache(async <T = any>(docId: string): Promise<T | null> => {
  try {
    const res = await fetch(`${FIRESTORE_BASE}/website_settings/${encodeURIComponent(docId)}`, {
      next: { revalidate: 120 },
    });
    if (!res.ok) return null;
    const json = await res.json();
    return parseFirestoreDocument(json) as unknown as T;
  } catch (err) {
    console.warn(`[Firestore REST] Error fetching website_settings/${docId}:`, err);
    return null;
  }
});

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
export const getProductByIdRest = cache(async (id: string): Promise<Product | null> => {
  try {
    const res = await fetch(`${FIRESTORE_BASE}/products/${encodeURIComponent(id)}`, {
      next: { revalidate: 120 },
    });
    if (!res.ok) return null;
    const json = await res.json();
    const parsed = parseFirestoreDocument(json);
    if (!parsed) return null;
    if (parsed.status && parsed.status !== 'published') return null;
    return parsed;
  } catch (err) {
    console.error(`[Firestore REST] Error fetching product by ID (${id}):`, err);
    return null;
  }
});

/**
 * Fetch all published products from Firestore REST API (30s revalidate + request deduplication for fast navigation).
 */
export const getAllProductsRest = cache(async (forceFresh = false): Promise<Product[]> => {
  try {
    const res = await fetch(
      `${FIRESTORE_BASE}/products?pageSize=200`,
      forceFresh ? { cache: 'no-store' } : { next: { revalidate: 120 } }
    );
    if (!res.ok) return [];
    const json = await res.json();
    const docs = json.documents || [];
    const products: Product[] = [];
    for (const d of docs) {
      const p = parseFirestoreDocument(d);
      if (p && (!p.status || p.status === 'published')) {
        products.push(p);
      }
    }
    return products;
  } catch (err) {
    console.error('[Firestore REST] Error fetching all products:', err);
    return [];
  }
});

/**
 * Fetch a product by slug (Arabic or English) or by direct ID.
 * Wrapped in React cache() to deduplicate requests across generateMetadata and page components.
 */
export const getProductBySlugRest = cache(async (rawSlug: string): Promise<Product | null> => {
  if (!rawSlug) return null;
  const decoded = decodeURIComponent(rawSlug).trim();
  const lower = decoded.toLowerCase();

  // 1. Search cached catalog first (fastest, 0 network requests)
  // Supports clean ASCII slugs, legacy Arabic slugs, ultra-short codes (/p/da83), and document IDs!
  const allProducts = await getAllProductsRest();
  for (const p of allProducts) {
    const slugAr = typeof p.slug === 'object' ? p.slug?.ar : p.slug;
    const slugEn = typeof p.slug === 'object' ? p.slug?.en : p.slug;
    const nameAr = typeof p.name === 'object' ? p.name?.ar : p.name;
    const nameEn = typeof p.name === 'object' ? p.name?.en : p.name;
    const shortCode = String((p as any).shortCode || '').trim().toLowerCase();
    const derivedCode = extractShortCode(slugAr || slugEn || '', p.id).toLowerCase();
    const legacySlugs: string[] = Array.isArray((p as any).legacySlugs)
      ? (p as any).legacySlugs.map((x: any) => String(x || '').trim())
      : [];

    if (
      p.id === decoded ||
      p.id.toLowerCase() === lower ||
      (shortCode && shortCode === lower) ||
      (derivedCode && derivedCode === lower) ||
      slugAr === decoded ||
      slugEn === decoded ||
      (slugAr && slugAr.toLowerCase() === lower) ||
      (slugEn && slugEn.toLowerCase() === lower) ||
      legacySlugs.some((ls) => ls === decoded || ls.toLowerCase() === lower) ||
      (nameAr && nameAr.trim() === decoded) ||
      (nameEn && nameEn.toLowerCase() === lower)
    ) {
      return p;
    }
  }

  // 2. Fallback: try direct document ID lookup if not found in catalog
  const direct = await getProductByIdRest(decoded);
  if (direct) return direct;

  return null;
});

/**
 * Fetch related products for a given product.
 * Prioritizes admin-curated IDs, then category matches, product type, and popularity.
 */
export async function getRelatedProductsRest(
  currentProduct: Product,
  limit: number = 4,
  providedCatalog?: Product[]
): Promise<Product[]> {
  try {
    const all = providedCatalog && providedCatalog.length > 0 ? providedCatalog : await getAllProductsRest();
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

