import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getAdminSession } from '@/lib/firebase/admin-auth';
import { COLLECTIONS } from '@/lib/firebase/collections';
import {
  extractBearerToken,
  restListCollection,
  restSetDoc,
} from '@/lib/firebase/server-firestore';
import { getGoogleServiceAccessToken } from '@/lib/push/fcm-v1';
import {
  generateCleanProductSlug,
  isCleanAsciiSlug,
} from '@/lib/utils/short-slug';

export const runtime = 'nodejs';

/**
 * POST /api/admin/products/shorten-slugs
 * One-click admin utility: converts all long/Arabic product slugs into short, clean,
 * professional ASCII slugs (e.g. "ramadan-doll-da83") + shortCode ("da83"), while preserving
 * EVERY previous Arabic slug inside `legacySlugs` so zero existing links or ads ever break!
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    let authToken: string | undefined;
    try {
      const sa = await getGoogleServiceAccessToken();
      authToken = sa?.accessToken;
    } catch {}
    if (!authToken) {
      authToken = extractBearerToken(req);
    }
    if (!authToken) {
      return NextResponse.json({ success: false, error: 'Missing server auth token' }, { status: 401 });
    }

    const products = await restListCollection(COLLECTIONS.PRODUCTS, authToken, 300);
    const usedSlugs = new Set<string>();
    const usedCodes = new Set<string>();

    // Pre-collect clean slugs/codes already in use
    for (const p of products) {
      const sAr = typeof p.slug === 'object' ? p.slug?.ar : p.slug;
      const sEn = typeof p.slug === 'object' ? p.slug?.en : p.slug;
      if (isCleanAsciiSlug(sAr)) usedSlugs.add(sAr.toLowerCase());
      if (isCleanAsciiSlug(sEn)) usedSlugs.add(sEn.toLowerCase());
      if (typeof p.shortCode === 'string' && p.shortCode.trim()) {
        usedCodes.add(p.shortCode.trim().toLowerCase());
      }
    }

    let updatedCount = 0;
    let skippedCount = 0;
    const sampleUpdates: Array<{ id: string; before: string; after: string; shortUrl: string }> = [];

    for (const p of products) {
      const oldAr = typeof p.slug === 'object' ? String(p.slug?.ar || '') : String(p.slug || '');
      const oldEn = typeof p.slug === 'object' ? String(p.slug?.en || '') : String(p.slug || '');
      const alreadyClean =
        isCleanAsciiSlug(oldAr) &&
        isCleanAsciiSlug(oldEn) &&
        typeof p.shortCode === 'string' &&
        p.shortCode.trim().length >= 4;

      if (alreadyClean) {
        skippedCount += 1;
        continue;
      }

      const nameAr = typeof p.name === 'object' ? String(p.name?.ar || '') : String(p.name || '');
      const nameEn = typeof p.name === 'object' ? String(p.name?.en || '') : '';

      let { slug, shortCode } = generateCleanProductSlug({
        nameAr,
        nameEn,
        existingSlug: oldAr || oldEn,
        productId: p.id,
      });

      // Guarantee uniqueness across catalog
      let attempt = 0;
      while (usedSlugs.has(slug.toLowerCase()) && slug.toLowerCase() !== oldAr.toLowerCase() && slug.toLowerCase() !== oldEn.toLowerCase()) {
        attempt += 1;
        const suffix = `${shortCode}${attempt}`;
        slug = `${slug.replace(/-[a-z0-9]{4,6}$/i, '')}-${suffix}`;
      }
      while (usedCodes.has(shortCode.toLowerCase()) && shortCode.toLowerCase() !== String(p.shortCode || '').toLowerCase()) {
        shortCode = `${shortCode}${Math.random().toString(36).slice(2, 4)}`;
      }
      usedSlugs.add(slug.toLowerCase());
      usedCodes.add(shortCode.toLowerCase());

      // Preserve all previous slugs so old WhatsApp / TikTok / Meta ad links keep working 100%!
      const legacySet = new Set<string>(
        Array.isArray(p.legacySlugs) ? p.legacySlugs.map((x: any) => String(x || '').trim()).filter(Boolean) : []
      );
      if (oldAr && oldAr !== slug) legacySet.add(oldAr);
      if (oldEn && oldEn !== slug) legacySet.add(oldEn);

      await restSetDoc(
        COLLECTIONS.PRODUCTS,
        p.id,
        {
          slug: { ar: slug, en: slug },
          shortCode,
          legacySlugs: Array.from(legacySet),
          updatedAt: new Date().toISOString(),
        },
        authToken,
        true
      );

      updatedCount += 1;
      if (sampleUpdates.length < 10) {
        sampleUpdates.push({
          id: p.id,
          before: oldAr || oldEn || p.id,
          after: slug,
          shortUrl: `https://www.givoraegy.com/p/${shortCode}`,
        });
      }
    }

    try {
      revalidatePath('/ar', 'layout');
      revalidatePath('/en', 'layout');
    } catch {}

    return NextResponse.json({
      success: true,
      total: products.length,
      updatedCount,
      skippedCount,
      sampleUpdates,
    });
  } catch (err: any) {
    console.error('[API /admin/products/shorten-slugs] Error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to shorten slugs' },
      { status: 500 }
    );
  }
}
