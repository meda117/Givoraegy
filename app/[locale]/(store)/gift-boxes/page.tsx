import type { Metadata } from 'next';
import { getMainCategories, DEFAULT_MAIN_CATEGORIES } from '@/lib/firebase/categories';
import { CategoryPageClient } from '@/components/store/category/category-page-client';
import type { Locale } from '@/types';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const loc = (locale === 'en' ? 'en' : 'ar') as Locale;
  const cats = await getMainCategories();
  const giftBoxesCat = cats.find((c) => c.slug === 'gift-boxes') || DEFAULT_MAIN_CATEGORIES[0];

  return {
    title: `${giftBoxesCat.name?.[loc] || giftBoxesCat.name?.ar} | Givora`,
    description:
      giftBoxesCat.description?.[loc] ||
      giftBoxesCat.description?.ar ||
      (loc === 'ar' ? 'بوكسات هدايا منسقة بعناية ومغلفة بأناقة' : 'Carefully curated gift collections'),
  };
}

export default async function GiftBoxesPage({ params }: Props) {
  const { locale } = await params;
  const loc = (locale === 'en' ? 'en' : 'ar') as Locale;

  const cats = await getMainCategories();
  const giftBoxesCat = cats.find((c) => c.slug === 'gift-boxes') || DEFAULT_MAIN_CATEGORIES[0];

  return (
    <CategoryPageClient
      title={giftBoxesCat.name?.[loc] || giftBoxesCat.name?.ar}
      description={
        giftBoxesCat.description?.[loc] ||
        giftBoxesCat.description?.ar ||
        (loc === 'ar'
          ? 'بوكسات هدايا منسقة بعناية ومغلفة بأناقة عشان تسعد حبايبك في كل مناسبة'
          : 'Curated gift collections designed and crafted with utmost care for your special occasions')
      }
      badge={giftBoxesCat.badge?.[loc] || giftBoxesCat.badge?.ar}
      mainCategory="gift-boxes"
      mainCategoryId={giftBoxesCat.id}
      subcategories={giftBoxesCat.subcategories || []}
      products={[]}
      locale={loc}
    />
  );
}
