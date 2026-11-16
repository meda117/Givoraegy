import { doc, getDoc, setDoc, onSnapshot } from 'firebase/firestore';
import { db } from './client';
import { COLLECTIONS } from './collections';
import type { MainCategoryConfig } from '@/types';

export const DEFAULT_MAIN_CATEGORIES: MainCategoryConfig[] = [
  {
    id: 'gift-boxes',
    slug: 'gift-boxes',
    name: { ar: 'بوكسات الهدايا', en: 'Gift Boxes' },
    description: {
      ar: 'بوكسات هدايا متكاملة منسقة بعناية لمختلف المناسبات السعيدة',
      en: 'Curated luxury gift boxes crafted for all special occasions',
    },
    badge: { ar: 'الأكثر طلباً', en: 'Best Seller' },
    order: 1,
    isVisible: true,
    subcategories: [
      { id: 'sub-boxes-men', slug: 'men-boxes', name: { ar: 'بوكسات رجالية', en: "Men's Boxes" }, order: 1, isVisible: true },
      { id: 'sub-boxes-women', slug: 'women-boxes', name: { ar: 'بوكسات نسائية', en: "Women's Boxes" }, order: 2, isVisible: true },
      { id: 'sub-boxes-couples', slug: 'couples-boxes', name: { ar: 'بوكسات رومانسية للأزواج', en: "Couples & Romantic Boxes" }, order: 3, isVisible: true },
    ],
  },
  {
    id: 'trending-gifts',
    slug: 'trending-gifts',
    name: { ar: 'هدايا تريندي ومخصصة', en: 'Trending & Custom Gifts' },
    description: {
      ar: 'هدايا مميزة تُصنع خصيصاً بالاسم والصور مع حفر ليزر عالي الدقة',
      en: 'Personalized gifts laser engraved with names and special memories',
    },
    badge: { ar: 'تخصيص بالاسم', en: 'Custom Engraved' },
    order: 2,
    isVisible: true,
    subcategories: [
      { id: 'sub-engraved-necklaces', slug: 'engraved-necklaces', name: { ar: 'سلاسل وإكسسوارات بالاسم', en: 'Personalized Jewelry' }, order: 1, isVisible: true },
      { id: 'sub-acrylic-plaques', slug: 'acrylic-plaques', name: { ar: 'أباجورات وإضاءات الصور المخصصة', en: 'Custom Photo Lamps' }, order: 2, isVisible: true },
      { id: 'sub-custom-keychains', slug: 'custom-keychains', name: { ar: 'ميداليات وحفر ليزر تذكاري', en: 'Engraved Keychains' }, order: 3, isVisible: true },
    ],
  },
];

let memoryCategoriesCache: { data: MainCategoryConfig[]; timestamp: number } | null = null;

export async function getMainCategories(forceRefresh = false): Promise<MainCategoryConfig[]> {
  const now = Date.now();
  if (!forceRefresh && memoryCategoriesCache && now - memoryCategoriesCache.timestamp < 30000) {
    return memoryCategoriesCache.data;
  }

  try {
    const snap = await getDoc(doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'main_categories'));
    if (snap.exists()) {
      const data = snap.data();
      if (Array.isArray(data.items) && data.items.length > 0) {
        const sorted = (data.items as MainCategoryConfig[]).sort((a, b) => (a.order || 0) - (b.order || 0));
        memoryCategoriesCache = { data: sorted, timestamp: now };
        return sorted;
      }
    }
  } catch (err) {
    console.warn('Failed to load main categories from Firestore, using defaults:', err);
  }

  memoryCategoriesCache = { data: DEFAULT_MAIN_CATEGORIES, timestamp: now };
  return DEFAULT_MAIN_CATEGORIES;
}

export async function saveMainCategories(items: MainCategoryConfig[]): Promise<void> {
  const sorted = [...items].sort((a, b) => (a.order || 0) - (b.order || 0));
  await setDoc(
    doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'main_categories'),
    {
      items: sorted,
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );
  memoryCategoriesCache = { data: sorted, timestamp: Date.now() };
}

export function listenMainCategories(callback: (categories: MainCategoryConfig[]) => void): () => void {
  return onSnapshot(
    doc(db, COLLECTIONS.WEBSITE_SETTINGS, 'main_categories'),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (Array.isArray(data.items) && data.items.length > 0) {
          const sorted = (data.items as MainCategoryConfig[]).sort((a, b) => (a.order || 0) - (b.order || 0));
          memoryCategoriesCache = { data: sorted, timestamp: Date.now() };
          callback(sorted);
          return;
        }
      }
      callback(DEFAULT_MAIN_CATEGORIES);
    },
    (err) => {
      console.warn('listenMainCategories listener warning:', err);
      callback(DEFAULT_MAIN_CATEGORIES);
    }
  );
}
