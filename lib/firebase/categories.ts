import { doc, getDoc, setDoc, onSnapshot } from 'firebase/firestore';
import { db, adminClientDb, adminAuth } from './client';
import { COLLECTIONS } from './collections';
import type { MainCategoryConfig } from '@/types';

export const DEFAULT_MAIN_CATEGORIES: MainCategoryConfig[] = [
  {
    id: 'gift-boxes',
    slug: 'gift-boxes',
    name: { ar: 'بوكسات الهدايا', en: 'Gift Boxes' },
    description: {
      ar: 'بوكسات هدايا متكاملة ومتنسقة بذوق عالي لكل المناسبات',
      en: 'Curated luxury gift boxes crafted for all special occasions',
    },
    badge: { ar: 'قسم البوكسات', en: 'Gift Boxes' },
    order: 1,
    isVisible: true,
    subcategories: [
      { id: 'sub-boxes-men', slug: 'men-boxes', name: { ar: 'بوكسات رجالي', en: "Men's Boxes" }, order: 1, isVisible: true },
      { id: 'sub-boxes-women', slug: 'women-boxes', name: { ar: 'بوكسات حريمي', en: "Women's Boxes" }, order: 2, isVisible: true },
      { id: 'sub-boxes-couples', slug: 'couples-boxes', name: { ar: 'بوكسات كابلز', en: 'Couples Boxes' }, order: 3, isVisible: true },
    ],
  },
  {
    id: 'trending-gifts',
    slug: 'trending-gifts',
    name: { ar: 'منتجات تريندي', en: 'Trending Products' },
    description: {
      ar: 'تشكيلة واسعة ومتجددة من أجدد المنتجات التريندي والمميزة اللي تكمّل ذوقك كل يوم',
      en: 'A wide, ever-evolving selection of the latest trendy products for everyday life',
    },
    badge: { ar: 'تريندي', en: 'Trending' },
    order: 2,
    isVisible: true,
    subcategories: [],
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

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((v) => stripUndefinedDeep(v)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

export async function saveMainCategories(items: MainCategoryConfig[]): Promise<void> {
  const sorted = stripUndefinedDeep([...items].sort((a, b) => (a.order || 0) - (b.order || 0)));
  const writeDb = adminAuth.currentUser ? adminClientDb : db;
  await setDoc(
    doc(writeDb, COLLECTIONS.WEBSITE_SETTINGS, 'main_categories'),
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
