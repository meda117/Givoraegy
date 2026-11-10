import { CategoryPageClient } from '@/components/store/category/category-page-client';
import type { Product } from '@/types';

type Props = { params: Promise<{ locale: string }> };

const SUBCATEGORIES = [
  { id: 'women', name: { ar: 'بوكسات نسائية', en: "Women's Gift Boxes" } },
  { id: 'men', name: { ar: 'بوكسات رجالية', en: "Men's Gift Boxes" } },
  { id: 'couples', name: { ar: 'بوكسات العشاق', en: "Couples Gift Boxes" } },
  { id: 'custom', name: { ar: 'بوكسات مخصصة', en: 'Customized Gift Boxes' } },
];

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  return {
    title: locale === 'ar' ? 'بوكسات الهدايا | Givora' : 'Gift Boxes | Givora',
    description: locale === 'ar' ? 'بوكسات هدايا شيك متنسقة بعناية ومغلفة تغليف فاخر' : 'Carefully curated luxury gift collections',
  };
}

export default async function GiftBoxesPage({ params }: Props) {
  const { locale } = await params;
  return (
    <CategoryPageClient
      title={locale === 'ar' ? 'بوكسات الهدايا' : 'Gift Boxes'}
      description={
        locale === 'ar'
          ? 'بوكسات هدايا شيك متنسقة بعناية ومغلفة تغليف فاخر عشان تفاجئ حبايبك في كل مناسبة حلوة'
          : 'Curated luxury gift collections designed and crafted with utmost care for your special occasions'
      }
      mainCategory="gift-boxes"
      subcategories={SUBCATEGORIES}
      products={[]}
      locale={locale as 'ar' | 'en'}
    />
  );
}
