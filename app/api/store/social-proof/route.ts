import { NextResponse } from 'next/server';
import { getAllProductsRest } from '@/lib/firebase/rest';
import { getPreferredProductSlug } from '@/lib/utils/short-slug';

export const revalidate = 300;

export async function GET() {
  try {
    const catalog = await getAllProductsRest();
    const items = catalog
      .slice(0, 40)
      .map((p) => {
        const cover = p.images?.find((img) => img.isCover)?.url || p.images?.[0]?.url || '';
        const nameAr =
          typeof p.name === 'object' ? p.name?.ar || p.name?.en || '' : String(p.name || '');
        const nameEn =
          typeof p.name === 'object' ? p.name?.en || p.name?.ar || '' : String(p.name || '');
        return {
          id: p.id,
          nameAr,
          nameEn,
          slug: getPreferredProductSlug(p),
          image: typeof cover === 'string' ? cover : '',
        };
      })
      .filter((p) => Boolean(p.nameAr) && Boolean(p.slug));

    return NextResponse.json(
      { items },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
        },
      }
    );
  } catch {
    return NextResponse.json({ items: [] });
  }
}
