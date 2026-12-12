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
  const title = `${giftBoxesCat.name?.[loc] || (loc === 'ar' ? 'بوكسات الهدايا' : 'Gift Boxes')} | ${loc === 'ar' ? 'جيفورا' : 'Givora'}`;
  const description =
    loc === 'ar'
      ? giftBoxesCat.description?.ar || 'بوكسات هدايا منسقة بعناية ومغلفة بأناقة'
      : giftBoxesCat.description?.en || 'Carefully curated luxury gift boxes delivered across Egypt';

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      siteName: loc === 'ar' ? 'جيفورا | Givora' : 'Givora',
      locale: loc === 'ar' ? 'ar_EG' : 'en_US',
      type: 'website',
    },
  };
}

export default async function GiftBoxesPage({ params }: Props) {
  const { locale } = await params;
  const loc = (locale === 'en' ? 'en' : 'ar') as Locale;

  const cats = await getMainCategories();
  const giftBoxesCat = cats.find((c) => c.slug === 'gift-boxes') || DEFAULT_MAIN_CATEGORIES[0];

  return (
    <CategoryPageClient
      title={giftBoxesCat.name?.[loc] || (loc === 'ar' ? 'بوكسات الهدايا' : 'Gift Boxes')}
      description={
        loc === 'ar'
          ? giftBoxesCat.description?.ar || 'بوكسات هدايا منسقة بعناية ومغلفة بأناقة عشان تسعد حبايبك في كل مناسبة'
          : giftBoxesCat.description?.en || 'Curated gift collections designed and crafted with utmost care for your special occasions'
      }
      badge={loc === 'ar' ? giftBoxesCat.badge?.ar : giftBoxesCat.badge?.en}
      mainCategory="gift-boxes"
      mainCategoryId={giftBoxesCat.id}
      subcategories={giftBoxesCat.subcategories || []}
      products={[]}
      locale={loc}
    />
  );
}
