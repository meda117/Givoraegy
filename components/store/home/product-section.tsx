'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { collection, getDocs, query, where, limit } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { ProductCard } from '@/components/store/product/product-card';
import { ProductGridSkeleton } from '@/components/ui/skeleton';
import type { Locale, MainCategory, Product } from '@/types';

// Curated default showcase items if the database has not yet been populated
const SHOWCASE_PRODUCTS: Product[] = [
  {
    id: '1',
    name: { ar: 'بوكس الورد الملكي الفاخر', en: 'Royal Luxury Rose Box', translationStatus: 'auto' },
    shortDescription: { ar: 'تنسيق ورود طبيعية تدوم سنة مع شوكولاتة بلجيكية فاخرة', en: 'Preserved eternal roses with Belgian chocolates', translationStatus: 'auto' },
    description: { ar: 'بوكس أنيق مجهز يدوياً بدقة فائقة ويشمل كارت إهداء راقي وتغليف فاخر.', en: 'Luxury curated gift box including handwritten card and premium packaging.', translationStatus: 'auto' },
    basePrice: 650,
    discountedPrice: 550,
    currency: 'EGP',
    images: [{ id: 'img-1', url: 'https://images.unsplash.com/photo-1549465220-1a8b9238cd48?w=800&auto=format&fit=crop&q=80', alt: { ar: 'بوكس الورد الملكي الفاخر', en: 'Royal Luxury Rose Box' }, isCover: true, order: 0 }],
    videos: [],
    isBestSeller: true,
    isFeatured: true,
    isNewArrival: false,
    slug: { ar: 'luxury-rose-box', en: 'luxury-rose-box', translationStatus: 'auto' },
    type: 'gift_box',
    status: 'published',
    badges: ['best_seller'],
    categoryIds: ['gift-boxes'],
    mainCategory: 'gift-boxes',
    inventory: 20,
    trackInventory: true,
    allowBackorder: false,
    variants: [],
    tags: ['luxury', 'roses'],
    boxContents: [],
    relatedProductIds: [],
    ratings: { average: 5.0, count: 32, distribution: {} },
    seo: {},
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-10T00:00:00Z',
  },
  {
    id: '2',
    name: { ar: 'سلسلة اسم بالفضة الإيطالي عيار 925', en: 'Custom Engraved 925 Silver Name Necklace', translationStatus: 'auto' },
    shortDescription: { ar: 'فضة إيطالي عيار 925 مطلية ذهب ومحفورة بالاسم حسب طلبك', en: '925 Italian silver gold-plated custom engraved necklace', translationStatus: 'auto' },
    description: { ar: 'سلسلة اسم مخصصة بحفر ليزر دقيق مع اختيار الخط العربي المناسب.', en: 'Laser engraved personalized name necklace in Italian 925 sterling silver.', translationStatus: 'auto' },
    basePrice: 350,
    currency: 'EGP',
    images: [{ id: 'img-2', url: 'https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?w=800&auto=format&fit=crop&q=80', alt: { ar: 'سلسلة اسم فضة', en: 'Custom Name Necklace' }, isCover: true, order: 0 }],
    videos: [],
    isNewArrival: true,
    isFeatured: false,
    isBestSeller: false,
    slug: { ar: 'personalized-name-necklace', en: 'personalized-name-necklace', translationStatus: 'auto' },
    type: 'engraved',
    status: 'published',
    badges: ['new'],
    categoryIds: ['trending-gifts'],
    mainCategory: 'trending-gifts',
    inventory: 35,
    trackInventory: true,
    allowBackorder: false,
    variants: [],
    tags: ['silver', 'necklace'],
    boxContents: [],
    relatedProductIds: [],
    ratings: { average: 4.9, count: 28, distribution: {} },
    seo: {},
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-10T00:00:00Z',
  },
  {
    id: '3',
    name: { ar: 'مج سيراميك فاخر مطبوع بالصورة والإهداء', en: 'Signature Printed Ceramic Mug with Custom Design', translationStatus: 'auto' },
    shortDescription: { ar: 'طباعة حرارية عالية الدقة ثابتة للأبد مع كارت إهداء خاص', en: 'High definition permanent thermal print with custom greeting card', translationStatus: 'auto' },
    description: { ar: 'مج سيراميك من خامات فائقة الجودة يتحمل الميكروويف وغسالة الأطباق.', en: 'Premium ceramic mug with custom photo imprint and luxury box.', translationStatus: 'auto' },
    basePrice: 220,
    currency: 'EGP',
    images: [{ id: 'img-3', url: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=800&auto=format&fit=crop&q=80', alt: { ar: 'مج سيراميك مطبوع', en: 'Custom Printed Mug' }, isCover: true, order: 0 }],
    videos: [],
    isFeatured: true,
    isNewArrival: false,
    isBestSeller: false,
    slug: { ar: 'printed-custom-mug', en: 'printed-custom-mug', translationStatus: 'auto' },
    type: 'printed',
    status: 'published',
    badges: [],
    categoryIds: ['trending-gifts'],
    mainCategory: 'trending-gifts',
    inventory: 50,
    trackInventory: true,
    allowBackorder: false,
    variants: [],
    tags: ['mug', 'printed'],
    boxContents: [],
    relatedProductIds: [],
    ratings: { average: 4.8, count: 19, distribution: {} },
    seo: {},
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-10T00:00:00Z',
  },
  {
    id: '4',
    name: { ar: 'بوكس الذكريات الرومانسي (كابلز)', en: "Romantic Memories Gift Box for Couples", translationStatus: 'auto' },
    shortDescription: { ar: 'ألبوم صور ميني، شمعة عطرية فاخرة، وشوكولاتة راقية', en: 'Mini photo album, scented candle, and luxury chocolates', translationStatus: 'auto' },
    description: { ar: 'تنسيق متكامل ولحظة رومانسية لا تُنسى مع إضاءة خافتة وتغليف هدايا ملكي.', en: 'Curated romance gift box featuring scented luxury candles and customized memories album.', translationStatus: 'auto' },
    basePrice: 850,
    discountedPrice: 720,
    currency: 'EGP',
    images: [{ id: 'img-4', url: 'https://images.unsplash.com/photo-1513519245088-0e12902e5a38?w=800&auto=format&fit=crop&q=80', alt: { ar: 'بوكس رومانسي كابلز', en: 'Couples Romantic Box' }, isCover: true, order: 0 }],
    videos: [],
    isBestSeller: true,
    isFeatured: false,
    isNewArrival: false,
    slug: { ar: 'couples-gift-box', en: 'couples-gift-box', translationStatus: 'auto' },
    type: 'gift_box',
    targetAudience: 'couples',
    status: 'published',
    badges: ['sale'],
    categoryIds: ['gift-boxes'],
    mainCategory: 'gift-boxes',
    inventory: 12,
    trackInventory: true,
    allowBackorder: false,
    variants: [],
    tags: ['couples', 'box'],
    boxContents: [],
    relatedProductIds: [],
    ratings: { average: 5.0, count: 41, distribution: {} },
    seo: {},
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-10T00:00:00Z',
  },
];

interface ProductSectionProps {
  title: string;
  source: 'trending' | 'best_sellers' | 'new_arrivals' | 'featured';
  locale: Locale;
  mainCategory?: MainCategory;
  viewAllHref?: string;
}

export function ProductSection({ title, source, locale, mainCategory, viewAllHref }: ProductSectionProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isSubscribed = true;

    async function loadProducts() {
      setIsLoading(true);
      try {
        const snap = await getDocs(collection(db, 'products'));
        if (!isSubscribed) return;

        if (!snap.empty) {
          const live: Product[] = [];
          snap.forEach((docSnap) => {
            const data = docSnap.data() as Product;
            if (data.status === 'published' || !data.status) {
              live.push({ ...(data as object), id: docSnap.id } as Product);
            }
          });

          if (live.length > 0) {
            setProducts(live.slice(0, 4));
            setIsLoading(false);
            return;
          }
        }
      } catch (err) {
        console.warn('Error fetching Firestore products:', err);
      }

      if (isSubscribed) {
        setProducts(SHOWCASE_PRODUCTS);
        setIsLoading(false);
      }
    }

    loadProducts();

    return () => {
      isSubscribed = false;
    };
  }, [source]);

  const href = viewAllHref || `/${locale}/${mainCategory || 'trending-gifts'}`;

  return (
    <div>
      {/* Section header */}
      <div className="flex items-end justify-between mb-8 pb-3 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <h2
            className="text-2xl md:text-3xl font-light text-neutral-950 dark:text-white"
            style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}
          >
            {title}
          </h2>
        </div>
        <Link
          href={href}
          className="flex items-center gap-1.5 text-xs font-semibold text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white transition-colors"
        >
          <span>{locale === 'ar' ? 'شوف الكل' : 'View All'}</span>
          <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
        </Link>
      </div>

      {/* Products Grid */}
      {isLoading ? (
        <ProductGridSkeleton count={4} />
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-6">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} locale={locale} />
          ))}
        </div>
      )}
    </div>
  );
}
