import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { ProductDetailClient } from '@/components/store/product/product-detail-client';
import { t } from '@/lib/utils';
import type { Locale, Product } from '@/types';

type Props = { params: Promise<{ locale: string; slug: string }> };

async function getProduct(slug: string): Promise<Product | null> {
  try {
    const decodedSlug = decodeURIComponent(slug).trim();

    // 1. Direct document ID lookup
    const directDoc = await getDoc(doc(db, 'products', decodedSlug));
    if (directDoc.exists()) {
      return { ...(directDoc.data() as object), id: directDoc.id } as Product;
    }

    // 2. Query by slug.ar
    const arQuery = query(collection(db, 'products'), where('slug.ar', '==', decodedSlug));
    const arSnap = await getDocs(arQuery);
    if (!arSnap.empty) {
      const d = arSnap.docs[0];
      return { ...(d.data() as object), id: d.id } as Product;
    }

    // 3. Query by slug.en
    const enQuery = query(collection(db, 'products'), where('slug.en', '==', decodedSlug));
    const enSnap = await getDocs(enQuery);
    if (!enSnap.empty) {
      const d = enSnap.docs[0];
      return { ...(d.data() as object), id: d.id } as Product;
    }

    // 4. Fallback search across all products (for hyphenated or varied casing)
    const allSnap = await getDocs(collection(db, 'products'));
    for (const d of allSnap.docs) {
      const p = d.data() as Product;
      const arSlug = p.slug?.ar;
      const enSlug = p.slug?.en;
      if (
        d.id === decodedSlug ||
        arSlug === decodedSlug ||
        enSlug === decodedSlug ||
        d.id.toLowerCase() === decodedSlug.toLowerCase() ||
        (arSlug && arSlug.toLowerCase() === decodedSlug.toLowerCase()) ||
        (enSlug && enSlug.toLowerCase() === decodedSlug.toLowerCase())
      ) {
        return { ...(p as object), id: d.id } as Product;
      }
    }
  } catch (err) {
    console.error('Error fetching product from Firestore:', err);
  }
  return null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const product = await getProduct(slug);

  if (!product) {
    return {
      title: locale === 'ar' ? 'الهدية غير موجودة | Givora' : 'Product Not Found | Givora',
    };
  }

  const productName = t(product.name, locale as Locale);
  const productDesc = t(product.shortDescription || product.description, locale as Locale);
  const coverImage = product.images?.find((img) => img.isCover)?.url || product.images?.[0]?.url;

  return {
    title: `${productName} | Givora`,
    description: productDesc,
    openGraph: {
      title: `${productName} | Givora`,
      description: productDesc,
      images: coverImage ? [coverImage] : [],
    },
  };
}

export default async function ProductDetailPage({ params }: Props) {
  const { locale, slug } = await params;
  const product = await getProduct(slug);

  if (!product) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-24 text-center">
        <h1 className="text-xl font-medium text-neutral-900 dark:text-white mb-3">
          {locale === 'ar' ? 'الهدية المطلوبة غير متوفرة أو تم تعديل الرابط' : 'The requested gift was not found'}
        </h1>
        <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-6">
          {locale === 'ar' ? 'تقدر تتصفح أحدث بوكسات وتشكيلات الهدايا في متجرنا' : 'Browse our active luxury collections'}
        </p>
      </div>
    );
  }

  return <ProductDetailClient product={product} locale={locale as Locale} />;
}
