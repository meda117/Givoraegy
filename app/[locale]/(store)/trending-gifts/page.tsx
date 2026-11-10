import { CategoryPageClient } from '@/components/store/category/category-page-client';
import type { Product } from '@/types';

type Props = { params: Promise<{ locale: string }> };

const SUBCATEGORIES = [
  { id: 'accessories', name: { ar: 'إكسسوارات', en: 'Accessories' } },
  { id: 'personalized', name: { ar: 'هدايا بالاسم', en: 'Personalized Gifts' } },
  { id: 'engraved', name: { ar: 'هدايا محفورة', en: 'Engraved Gifts' } },
  { id: 'printed', name: { ar: 'مطبوعات مخصصة', en: 'Printed Gifts' } },
  { id: 'chocolates', name: { ar: 'شوكولاتة مخصصة', en: 'Custom Chocolates' } },
];

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  return {
    title: locale === 'ar' ? 'هدايا تريندي | Givora' : 'Trending Gifts | Givora',
    description: locale === 'ar' ? 'أجدد أفكار الهدايا الإبداعية اللي طالعة تريند' : 'The latest creative and personalized gift trends',
  };
}

export default async function TrendingGiftsPage({ params }: Props) {
  const { locale } = await params;
  return (
    <CategoryPageClient
      title={locale === 'ar' ? 'هدايا تريندي' : 'Trending Gifts'}
      description={
        locale === 'ar'
          ? 'أجدد أفكار الهدايا الإبداعية اللي طالعة تريند، تقدّر تخصصها بالاسم والصور عشان تفرح اللي بتحبهم'
          : 'Discover the latest creative, personalized gift ideas that express your sentiments with modern flair'
      }
      mainCategory="trending-gifts"
      subcategories={SUBCATEGORIES}
      products={[]}
      locale={locale as 'ar' | 'en'}
    />
  );
}
