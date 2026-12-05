import type { MetadataRoute } from 'next';
import { getAllProductsRest, getWebsiteSettingRest } from '@/lib/firebase/rest';
import { DEFAULT_MAIN_CATEGORIES } from '@/lib/firebase/categories';
import type { MainCategoryConfig } from '@/types';

export const dynamic = 'force-dynamic';

const SITE_URL = (
  process.env.NEXT_PUBLIC_APP_URL && !process.env.NEXT_PUBLIC_APP_URL.includes('localhost')
    ? process.env.NEXT_PUBLIC_APP_URL
    : 'https://www.givoraegy.com'
).replace(/\/$/, '');

function toSafeDate(value: unknown, fallback: Date): Date {
  if (!value) return fallback;
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const entries: MetadataRoute.Sitemap = [];
  const seen = new Set<string>();

  const pushEntry = (entry: MetadataRoute.Sitemap[number]) => {
    if (seen.has(entry.url)) return;
    seen.add(entry.url);
    entries.push(entry);
  };

  // 1. Storefront Homepages (AR + EN)
  pushEntry({
    url: `${SITE_URL}/ar`,
    lastModified: now,
    changeFrequency: 'daily',
    priority: 1.0,
    alternates: {
      languages: {
        ar: `${SITE_URL}/ar`,
        en: `${SITE_URL}/en`,
      },
    },
  });
  pushEntry({
    url: `${SITE_URL}/en`,
    lastModified: now,
    changeFrequency: 'daily',
    priority: 0.9,
    alternates: {
      languages: {
        ar: `${SITE_URL}/ar`,
        en: `${SITE_URL}/en`,
      },
    },
  });

  // 2. Public utility pages
  for (const path of ['search', 'track-order']) {
    pushEntry({
      url: `${SITE_URL}/ar/${path}`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.6,
      alternates: {
        languages: {
          ar: `${SITE_URL}/ar/${path}`,
          en: `${SITE_URL}/en/${path}`,
        },
      },
    });
    pushEntry({
      url: `${SITE_URL}/en/${path}`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.5,
      alternates: {
        languages: {
          ar: `${SITE_URL}/ar/${path}`,
          en: `${SITE_URL}/en/${path}`,
        },
      },
    });
  }

  // 3. Main Categories & Subcategories (live from Firestore REST, fallback to defaults)
  let categories: MainCategoryConfig[] = DEFAULT_MAIN_CATEGORIES;
  try {
    const catDoc = await getWebsiteSettingRest<{ items?: MainCategoryConfig[] }>('main_categories');
    if (catDoc?.items && Array.isArray(catDoc.items) && catDoc.items.length > 0) {
      categories = catDoc.items;
    }
  } catch {
    categories = DEFAULT_MAIN_CATEGORIES;
  }

  for (const cat of categories) {
    if (cat.isVisible === false || !cat.slug) continue;
    const slug = encodeURIComponent(cat.slug);
    pushEntry({
      url: `${SITE_URL}/ar/${slug}`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.9,
      alternates: {
        languages: {
          ar: `${SITE_URL}/ar/${slug}`,
          en: `${SITE_URL}/en/${slug}`,
        },
      },
    });
    pushEntry({
      url: `${SITE_URL}/en/${slug}`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.85,
      alternates: {
        languages: {
          ar: `${SITE_URL}/ar/${slug}`,
          en: `${SITE_URL}/en/${slug}`,
        },
      },
    });

    for (const sub of cat.subcategories || []) {
      if (sub.isVisible === false || !sub.slug) continue;
      const subSlug = encodeURIComponent(sub.slug);
      pushEntry({
        url: `${SITE_URL}/ar/${slug}/${subSlug}`,
        lastModified: now,
        changeFrequency: 'daily',
        priority: 0.85,
        alternates: {
          languages: {
            ar: `${SITE_URL}/ar/${slug}/${subSlug}`,
            en: `${SITE_URL}/en/${slug}/${subSlug}`,
          },
        },
      });
      pushEntry({
        url: `${SITE_URL}/en/${slug}/${subSlug}`,
        lastModified: now,
        changeFrequency: 'daily',
        priority: 0.8,
        alternates: {
          languages: {
            ar: `${SITE_URL}/ar/${slug}/${subSlug}`,
            en: `${SITE_URL}/en/${slug}/${subSlug}`,
          },
        },
      });
    }
  }

  // 4. Published Products (live from Firestore REST)
  try {
    const products = await getAllProductsRest();
    for (const product of products) {
      const rawSlugAr = typeof product.slug === 'object' ? product.slug?.ar : product.slug;
      const rawSlugEn = typeof product.slug === 'object' ? product.slug?.en : product.slug;
      const slugAr = encodeURIComponent((rawSlugAr || rawSlugEn || product.id || '').trim());
      const slugEn = encodeURIComponent((rawSlugEn || rawSlugAr || product.id || '').trim());
      if (!slugAr) continue;

      const lastModified = toSafeDate(product.updatedAt || product.createdAt, now);

      pushEntry({
        url: `${SITE_URL}/ar/products/${slugAr}`,
        lastModified,
        changeFrequency: 'weekly',
        priority: 0.8,
        alternates: {
          languages: {
            ar: `${SITE_URL}/ar/products/${slugAr}`,
            en: `${SITE_URL}/en/products/${slugEn}`,
          },
        },
      });
      pushEntry({
        url: `${SITE_URL}/en/products/${slugEn}`,
        lastModified,
        changeFrequency: 'weekly',
        priority: 0.75,
        alternates: {
          languages: {
            ar: `${SITE_URL}/ar/products/${slugAr}`,
            en: `${SITE_URL}/en/products/${slugEn}`,
          },
        },
      });
    }
  } catch (err) {
    console.warn('[Sitemap] Error loading products:', err);
  }

  return entries;
}
