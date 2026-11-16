import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getMainCategories, DEFAULT_MAIN_CATEGORIES } from '@/lib/firebase/categories';
import { CategoryPageClient } from '@/components/store/category/category-page-client';
import type { Locale } from '@/types';

type Props = { params: Promise<{ locale: string; subCategorySlug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, subCategorySlug } = await params;
  const loc = (locale === 'en' ? 'en' : 'ar') as Locale;
  const cats = await getMainCategories();
  const giftBoxesCat = cats.find((c) => c.slug === 'gift-boxes') || DEFAULT_MAIN_CATEGORIES[0];
  const sub = (giftBoxesCat.subcategories || []).find(
    (s) => s.slug === subCategorySlug || s.id === subCategorySlug
  );

  const subName = sub ? sub.name?.[loc] || sub.name?.ar : '';
  const mainName = giftBoxesCat.name?.[loc] || giftBoxesCat.name?.ar;

  return {
    title: subName ? `${subName} - ${mainName} | Givora` : `${mainName} | Givora`,
    description: giftBoxesCat.description?.[loc] || giftBoxesCat.description?.ar,
  };
}

export default async function GiftBoxesSubcategoryPage({ params }: Props) {
  const { locale, subCategorySlug } = await params;
  const loc = (locale === 'en' ? 'en' : 'ar') as Locale;

  const cats = await getMainCategories();
  const giftBoxesCat = cats.find((c) => c.slug === 'gift-boxes') || DEFAULT_MAIN_CATEGORIES[0];
  const sub = (giftBoxesCat.subcategories || []).find(
    (s) => s.slug === subCategorySlug || s.id === subCategorySlug
  );

  return (
    <CategoryPageClient
      title={giftBoxesCat.name?.[loc] || giftBoxesCat.name?.ar}
      description={
        giftBoxesCat.description?.[loc] ||
        giftBoxesCat.description?.ar ||
        (loc === 'ar'
          ? 'بوكسات هدايا منسقة بعناية ومغلفة بأناقة عشان تسعد حبايبك في كل مناسبة'
          : 'Curated gift collections designed and crafted with utmost care')
      }
      badge={giftBoxesCat.badge?.[loc] || giftBoxesCat.badge?.ar}
      mainCategory="gift-boxes"
      mainCategoryId={giftBoxesCat.id}
      subcategories={giftBoxesCat.subcategories || []}
      products={[]}
      locale={loc}
      initialSubcategory={sub ? sub.slug || sub.id : subCategorySlug}
    />
  );
}
