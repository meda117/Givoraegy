'use client';
import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { doc, getDoc, collection, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import {
  Heart,
  ShoppingBag,
  Check,
  Gift,
  Package,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Truck,
  Palette,
  Shapes,
  Gem,
  Info,
  Ruler,
  Share2,
  AlertCircle,
  Zap,
  ArrowLeft,
  PlayCircle,
  ExternalLink,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useCartStore } from '@/lib/store/cart';
import { useWishlistStore } from '@/lib/store/wishlist';
import { getMainCategories, DEFAULT_MAIN_CATEGORIES } from '@/lib/firebase/categories';
import { cn, formatPrice, calculateDiscount, t } from '@/lib/utils';
import { trackPixelViewContent } from '@/lib/marketing/pixels';
import { ProductReviews } from './product-reviews';
import { RelatedProducts } from './related-products';
import { LiveViewersBadge } from './live-viewers-badge';
import { getShortShareUrl } from '@/lib/utils/short-slug';
import type { Locale, Product, OrderCustomizationSnapshot, ProductVariationItem, MainCategoryConfig } from '@/types';

interface ProductDetailProps {
  product: Product | null;
  slug?: string;
  locale: Locale;
  relatedProducts?: Product[];
}

export function ProductDetailClient({
  product: initialProduct,
  slug,
  locale,
  relatedProducts = [],
}: ProductDetailProps) {
  const isAr = locale === 'ar';
  const [liveProduct, setLiveProduct] = useState<Product | null>(initialProduct);
  const [isClientLoading, setIsClientLoading] = useState(!initialProduct);

  // Fire ViewContent across Meta / TikTok / Google Pixels matched by Firestore Product ID
  useEffect(() => {
    if (!liveProduct?.id) return;
    const pBase = Number((liveProduct as any).basePrice ?? (liveProduct as any).price ?? 0);
    const pDisc = Number((liveProduct as any).discountedPrice ?? 0);
    const effectivePrice = pDisc > 0 && pDisc < pBase ? pDisc : pBase;
    const pName =
      typeof liveProduct.name === 'object'
        ? liveProduct.name?.ar || liveProduct.name?.en || 'منتج جيفورا'
        : String(liveProduct.name || 'منتج جيفورا');
    trackPixelViewContent({
      id: liveProduct.id,
      name: pName,
      price: effectivePrice,
      category: (liveProduct as any).categoryNameAr || (liveProduct as any).categoryId || '',
    });
  }, [liveProduct?.id]);

  useEffect(() => {
    if (liveProduct) return;
    if (!slug) {
      setIsClientLoading(false);
      return;
    }
    const currentSlug = slug;
    async function loadClientProduct() {
      try {
        const decoded = decodeURIComponent(currentSlug).trim();
        const directDoc = await getDoc(doc(db, 'products', decoded));
        if (directDoc.exists()) {
          const directData = directDoc.data() as Product;
          if (!directData.status || directData.status === 'published') {
            setLiveProduct({ ...(directData as object), id: directDoc.id } as Product);
          }
          setIsClientLoading(false);
          return;
        }
        const snap = await getDocs(collection(db, 'products'));
        for (const d of snap.docs) {
          const p = d.data() as Product;
          if (p.status && p.status !== 'published') continue;
          const slugAr = typeof p.slug === 'object' ? p.slug?.ar : p.slug;
          const slugEn = typeof p.slug === 'object' ? p.slug?.en : p.slug;
          if (
            d.id === decoded ||
            slugAr === decoded ||
            slugEn === decoded ||
            d.id.toLowerCase() === decoded.toLowerCase() ||
            (slugAr && slugAr.toLowerCase() === decoded.toLowerCase()) ||
            (slugEn && slugEn.toLowerCase() === decoded.toLowerCase())
          ) {
            setLiveProduct({ ...(p as object), id: d.id } as Product);
            setIsClientLoading(false);
            return;
          }
        }
      } catch (err) {
        console.warn('Client fallback fetch error:', err);
      } finally {
        setIsClientLoading(false);
      }
    }
    loadClientProduct();
  }, [slug, liveProduct]);

  if (isClientLoading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-28 flex flex-col items-center justify-center gap-3">
        <div className="w-8 h-8 border-2 border-black dark:border-white border-t-transparent animate-spin rounded-full" />
        <p className="text-xs text-neutral-500">
          {isAr ? 'ثواني وبنجهزلك تفاصيل المنتج...' : 'Loading product details...'}
        </p>
      </div>
    );
  }

  if (!liveProduct) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-24 text-center">
        <h1 className="text-xl font-bold text-neutral-900 dark:text-white mb-3">
          {isAr ? 'المنتج ده مش موجود أو الرابط اتغير' : 'The requested product was not found'}
        </h1>
        <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-6">
          {isAr ? 'تقدر تتصفح أحدث المنتجات والأقسام الموجودة في المتجر دلوقتي' : 'Browse our active collections'}
        </p>
        <Link href={`/${locale}`}>
          <Button variant="outline">{isAr ? 'ارجع للرئيسية' : 'Back to Home'}</Button>
        </Link>
      </div>
    );
  }

  return (
    <ProductDetailView
      product={liveProduct}
      locale={locale}
      relatedProducts={relatedProducts}
    />
  );
}

interface VariantSectionConfig {
  key: 'color' | 'size' | 'material' | 'shape' | 'custom';
  label: string;
  attributeKey: string;
  icon: any;
  items: ProductVariationItem[];
  selectedValue: string;
  onSelect: (item: ProductVariationItem) => void;
}

function ProductDetailView({
  product,
  locale,
  relatedProducts = [],
}: {
  product: Product;
  locale: Locale;
  relatedProducts?: Product[];
}) {
  const isAr = locale === 'ar';
  const router = useRouter();
  const isWishlisted = useWishlistStore((state) => state.isInWishlist(product.id));
  const toggleWishlist = useWishlistStore((state) => state.toggleWishlist);

  const [quantity, setQuantity] = useState(1);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [activeTab, setActiveTab] = useState<'details' | 'contents'>('details');
  const [addedToCart, setAddedToCart] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [mainCats, setMainCats] = useState<MainCategoryConfig[]>(DEFAULT_MAIN_CATEGORIES);

  useEffect(() => {
    getMainCategories().then((cats) => {
      if (cats && cats.length > 0) setMainCats(cats);
    }).catch(() => {});
  }, []);

  const matchedMainCat = useMemo(() => {
    const slugTarget = product.mainCategory || (product.type === 'gift_box' || product.type === 'gift-box' ? 'gift-boxes' : 'trending-gifts');
    return mainCats.find((c) => c.slug === slugTarget || c.id === slugTarget);
  }, [mainCats, product.mainCategory, product.type]);

  // Auto-select any variant group that has ONLY 1 option; require explicit selection ONLY when > 1 option
  const [selectedColor, setSelectedColor] = useState(() =>
    product.hasColors && Array.isArray(product.colors) && product.colors.length === 1
      ? product.colors[0].name
      : ''
  );
  const [selectedSize, setSelectedSize] = useState(() =>
    product.hasSizes && Array.isArray(product.sizes) && product.sizes.length === 1
      ? product.sizes[0].name
      : ''
  );
  const [selectedMaterial, setSelectedMaterial] = useState(() =>
    product.hasMaterials && Array.isArray(product.materials) && product.materials.length === 1
      ? product.materials[0].name
      : ''
  );
  const [selectedShape, setSelectedShape] = useState(() =>
    product.hasShapes && Array.isArray(product.shapes) && product.shapes.length === 1
      ? product.shapes[0].name
      : ''
  );
  const [selectedOption, setSelectedOption] = useState(() =>
    product.hasCustomOptions && Array.isArray(product.customOptions) && product.customOptions.length === 1
      ? product.customOptions[0].name
      : ''
  );
  const [customSelectedImage, setCustomSelectedImage] = useState<string | null>(null);
  const [missingKeys, setMissingKeys] = useState<string[]>([]);

  useEffect(() => {
    setSelectedColor(
      product.hasColors && Array.isArray(product.colors) && product.colors.length === 1
        ? product.colors[0].name
        : ''
    );
    setSelectedSize(
      product.hasSizes && Array.isArray(product.sizes) && product.sizes.length === 1
        ? product.sizes[0].name
        : ''
    );
    setSelectedMaterial(
      product.hasMaterials && Array.isArray(product.materials) && product.materials.length === 1
        ? product.materials[0].name
        : ''
    );
    setSelectedShape(
      product.hasShapes && Array.isArray(product.shapes) && product.shapes.length === 1
        ? product.shapes[0].name
        : ''
    );
    setSelectedOption(
      product.hasCustomOptions && Array.isArray(product.customOptions) && product.customOptions.length === 1
        ? product.customOptions[0].name
        : ''
    );
    setMissingKeys([]);
    setCustomSelectedImage(null);
  }, [product.id]);

  const name = t(product.name, locale);
  const description = t(product.description, locale);
  const shortDescription = t(product.shortDescription, locale);
  const hasDiscount = !!product.discountedPrice && product.discountedPrice < product.basePrice;
  const basePriceToUse = hasDiscount ? product.discountedPrice! : product.basePrice;
  const discountPct = hasDiscount
    ? calculateDiscount(product.basePrice, product.discountedPrice!)
    : 0;

  // Build active variant sections dynamically based on what admin configured
  const variantSections = useMemo<VariantSectionConfig[]>(() => {
    const sections: VariantSectionConfig[] = [];

    if (product.hasColors && Array.isArray(product.colors) && product.colors.length > 0) {
      sections.push({
        key: 'color',
        label: isAr ? 'الألوان المتاحة' : 'Available Colors',
        attributeKey: isAr ? 'اللون' : 'Color',
        icon: Palette,
        items: product.colors,
        selectedValue: selectedColor,
        onSelect: (item) => {
          setSelectedColor(item.name);
          setMissingKeys((prev) => prev.filter((k) => k !== 'color'));
          if (item.imageUrl) setCustomSelectedImage(item.imageUrl);
        },
      });
    }

    if (product.hasSizes && Array.isArray(product.sizes) && product.sizes.length > 0) {
      sections.push({
        key: 'size',
        label: isAr ? 'المقاسات / الأحجام المتاحة' : 'Available Sizes',
        attributeKey: isAr ? 'المقاس / الحجم' : 'Size',
        icon: Ruler,
        items: product.sizes,
        selectedValue: selectedSize,
        onSelect: (item) => {
          setSelectedSize(item.name);
          setMissingKeys((prev) => prev.filter((k) => k !== 'size'));
          if (item.imageUrl) setCustomSelectedImage(item.imageUrl);
        },
      });
    }

    if (product.hasMaterials && Array.isArray(product.materials) && product.materials.length > 0) {
      sections.push({
        key: 'material',
        label: isAr ? 'الخامات المتاحة' : 'Available Materials',
        attributeKey: isAr ? 'الخامة' : 'Material',
        icon: Gem,
        items: product.materials,
        selectedValue: selectedMaterial,
        onSelect: (item) => {
          setSelectedMaterial(item.name);
          setMissingKeys((prev) => prev.filter((k) => k !== 'material'));
          if (item.imageUrl) setCustomSelectedImage(item.imageUrl);
        },
      });
    }

    if (product.hasShapes && Array.isArray(product.shapes) && product.shapes.length > 0) {
      sections.push({
        key: 'shape',
        label: isAr ? 'الأشكال والموديلات المتاحة' : 'Available Shapes',
        attributeKey: isAr ? 'الشكل' : 'Shape',
        icon: Shapes,
        items: product.shapes,
        selectedValue: selectedShape,
        onSelect: (item) => {
          setSelectedShape(item.name);
          setMissingKeys((prev) => prev.filter((k) => k !== 'shape'));
          if (item.imageUrl) setCustomSelectedImage(item.imageUrl);
        },
      });
    }

    if (product.hasCustomOptions && Array.isArray(product.customOptions) && product.customOptions.length > 0) {
      const customLabel = product.customOptionsLabel || (isAr ? 'الإضافات والخيارات المتاحة' : 'Available Options');
      sections.push({
        key: 'custom',
        label: customLabel,
        attributeKey: customLabel,
        icon: Package,
        items: product.customOptions,
        selectedValue: selectedOption,
        onSelect: (item) => {
          setSelectedOption(item.name);
          setMissingKeys((prev) => prev.filter((k) => k !== 'custom'));
          if (item.imageUrl) setCustomSelectedImage(item.imageUrl);
        },
      });
    }

    return sections;
  }, [
    product,
    isAr,
    selectedColor,
    selectedSize,
    selectedMaterial,
    selectedShape,
    selectedOption,
  ]);

  // Dynamic unit price: if any selected variant has an explicit price > 0, use it; else keep basePriceToUse
  const unitPrice = useMemo(() => {
    for (const sec of variantSections) {
      if (sec.selectedValue) {
        const chosen = sec.items.find((i) => i.name === sec.selectedValue);
        if (chosen?.price && chosen.price > 0) {
          return chosen.price;
        }
      }
    }
    return basePriceToUse;
  }, [variantSections, basePriceToUse]);

  // Images list
  const imagesList: string[] = useMemo(() => {
    const raw = product.images || [];
    const coverFirst = [...raw].sort((a: any, b: any) => (b?.isCover ? 1 : 0) - (a?.isCover ? 1 : 0));
    return coverFirst
      .map((img: any) => (typeof img === 'string' ? img : img?.url))
      .filter(Boolean);
  }, [product.images]);

  const activeImageSrc = customSelectedImage || imagesList[currentImageIndex] || imagesList[0] || '';

  const isPrintable = !!(product.isPrintable || product.type === 'printed' || (product as any).printedConfig);
  const maxPhotosAllowed = product.maxPhotos || (product as any).maxPhotos || 1;
  const isEngravable = !!(product.isEngravable || product.type === 'engraved' || (product as any).engravedConfig);
  const hasBoxContents = Array.isArray(product.boxContents) && product.boxContents.length > 0;
  const totalPrice = unitPrice * quantity;

  // Track product view for customer profile
  useEffect(() => {
    if (!product?.id) return;
    try {
      const prodName = typeof product.name === 'object' ? product.name.ar || product.name.en : String(product.name);
      const viewedItem = {
        productId: product.id,
        productName: prodName,
        productImage: imagesList[0] || '',
        price: basePriceToUse || product.basePrice,
        viewedAt: new Date().toISOString(),
      };

      const stored = localStorage.getItem('givora_viewed_products');
      let list = stored ? JSON.parse(stored) : [];
      list = [viewedItem, ...list.filter((x: any) => x.productId !== product.id)].slice(0, 30);
      localStorage.setItem('givora_viewed_products', JSON.stringify(list));

      import('@/lib/firebase/client').then(({ auth, db }) => {
        const user = auth.currentUser;
        if (user?.uid) {
          import('firebase/firestore').then(({ doc, setDoc, arrayUnion }) => {
            const custRef = doc(db, 'customers', user.uid);
            setDoc(
              custRef,
              {
                viewedProducts: arrayUnion(viewedItem),
                lastActiveAt: new Date().toISOString(),
              },
              { merge: true }
            ).catch(() => {});
          });
        }
      });
    } catch (_) {}
  }, [product.id, imagesList, basePriceToUse, product.basePrice, product.name]);

  // Validate required variant selections (ONLY required when a group has MORE than 1 option)
  const validateAndAdd = (): boolean => {
    const missing = variantSections.filter((s) => s.items.length > 1 && !s.selectedValue);
    if (missing.length > 0) {
      setMissingKeys(missing.map((m) => m.key));
      const el = document.getElementById(`variant-group-${missing[0].key}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return false;
    }

    const selectedAttributes: Record<string, string> = {};
    for (const sec of variantSections) {
      const resolvedValue = sec.selectedValue || (sec.items.length === 1 ? sec.items[0].name : '');
      if (resolvedValue) {
        selectedAttributes[sec.attributeKey] = resolvedValue;
      }
    }

    const resolvedColor =
      selectedColor || (product.hasColors && product.colors?.length === 1 ? product.colors[0].name : '');
    const resolvedSize =
      selectedSize || (product.hasSizes && product.sizes?.length === 1 ? product.sizes[0].name : '');
    const resolvedShape =
      selectedShape || (product.hasShapes && product.shapes?.length === 1 ? product.shapes[0].name : '');
    const resolvedMaterial =
      selectedMaterial || (product.hasMaterials && product.materials?.length === 1 ? product.materials[0].name : '');

    const snapshot: OrderCustomizationSnapshot = {
      productType: product.type,
      isPrintable,
      maxPhotos: isPrintable ? maxPhotosAllowed : undefined,
      isEngravable,
      selectedColor: resolvedColor || undefined,
      selectedSize: resolvedSize || undefined,
      selectedShape: resolvedShape || undefined,
      selectedMaterial: resolvedMaterial || undefined,
      selectedAttributes: Object.keys(selectedAttributes).length > 0 ? selectedAttributes : undefined,
    };

    useCartStore.getState().addItem({
      id: `cart_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      productId: product.id,
      productName: product.name,
      productSlug: product.slug,
      productImage: activeImageSrc || undefined,
      productType: product.type,
      unitPrice,
      customizationPrice: 0,
      quantity,
      customizationSnapshot: snapshot,
    });

    return true;
  };

  const handleAddToCart = () => {
    if (!validateAndAdd()) return;
    setAddedToCart(true);
    setTimeout(() => setAddedToCart(false), 4000);
  };

  const handleBuyNow = () => {
    if (!validateAndAdd()) return;
    router.push(`/${locale}/checkout`);
  };

  const handleShare = async () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.givoraegy.com';
    const shareUrl = product ? getShortShareUrl(product, origin) : typeof window !== 'undefined' ? window.location.href : '';
    try {
      if (navigator.share) {
        await navigator.share({
          title: name,
          text: shortDescription || name,
          url: shareUrl,
        });
      } else {
        await navigator.clipboard.writeText(shareUrl);
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2500);
      }
    } catch (_) {}
  };

  const missingLabels = variantSections
    .filter((s) => missingKeys.includes(s.key))
    .map((s) => s.label);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 md:py-12">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400 mb-6">
        <Link href={`/${locale}`} className="hover:text-black dark:hover:text-white transition-colors font-semibold">
          {isAr ? 'الرئيسية' : 'Home'}
        </Link>
        <span>/</span>
        <Link
          href={`/${locale}/${matchedMainCat?.slug || product.mainCategory || 'trending-gifts'}`}
          className="hover:text-black dark:hover:text-white transition-colors font-semibold"
        >
          {matchedMainCat?.name?.[locale] ||
            matchedMainCat?.name?.ar ||
            (product.mainCategory === 'gift-boxes' || product.type === 'gift_box'
              ? isAr ? 'بوكسات الهدايا' : 'Gift Boxes'
              : isAr ? 'منتجات تريندي' : 'Trending Products')}
        </Link>
        <span>/</span>
        <span className="text-neutral-900 dark:text-white font-bold truncate max-w-[200px] sm:max-w-xs">
          {name}
        </span>
      </nav>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-14">
        {/* ============================================================
            GALLERY COLUMN
           ============================================================ */}
        <div className="space-y-4">
          <div className="relative aspect-square rounded-md overflow-hidden bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
            {activeImageSrc ? (
              <Image
                src={activeImageSrc}
                alt={name}
                fill
                className="object-cover transition-all duration-300"
                sizes="(max-width: 1024px) 100vw, 50vw"
                priority
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-3 text-neutral-400 dark:text-neutral-600">
                {product.type === 'gift_box' || product.type === 'gift-box' ? (
                  <Gift className="h-16 w-16 stroke-[1.2]" />
                ) : (
                  <Package className="h-16 w-16 stroke-[1.2]" />
                )}
                <span className="text-xs font-bold tracking-wider uppercase">
                  {product.type === 'gift_box' || product.type === 'gift-box'
                    ? isAr ? 'بوكس هدايا جيفورا' : 'Givora Gift Box'
                    : isAr ? 'منتج مميز' : 'Featured Product'}
                </span>
              </div>
            )}

            {/* Top Left Luxury Badges */}
            <div className="absolute top-3.5 start-3.5 flex flex-col gap-1.5 z-10 pointer-events-none">
              {hasDiscount && (
                <span className="inline-flex items-center gap-1 bg-red-600 text-white text-xs font-black px-3 py-1 rounded-xs tracking-wider shadow-md">
                  <span>SALE</span>
                  <span>-{discountPct}%</span>
                </span>
              )}
              {product.isBestSeller && (
                <span className="bg-[#FBBC04] text-neutral-950 text-[11px] font-black px-2.5 py-0.5 rounded-xs shadow-sm">
                  {isAr ? 'الأكتر طلباً' : 'Best Seller'}
                </span>
              )}
              {product.isNewArrival && (
                <span className="bg-black/85 text-white dark:bg-white dark:text-black text-[11px] font-extrabold px-2.5 py-0.5 rounded-xs shadow-sm">
                  {isAr ? 'جديد' : 'New'}
                </span>
              )}
            </div>

            {/* Top Right Share & Wishlist Quick Buttons */}
            <div className="absolute top-3.5 end-3.5 flex flex-col gap-2 z-10">
              <button
                type="button"
                onClick={() => toggleWishlist(product.id)}
                className={cn(
                  'w-10 h-10 rounded-full border flex items-center justify-center shadow-sm transition-all cursor-pointer',
                  isWishlisted
                    ? 'bg-red-600 text-white border-red-600'
                    : 'bg-white/95 dark:bg-black/85 text-neutral-800 dark:text-white border-neutral-200 dark:border-neutral-700 hover:scale-105'
                )}
                aria-label="المفضلة"
              >
                <Heart className="h-4 w-4" fill={isWishlisted ? 'currentColor' : 'none'} />
              </button>
              <button
                type="button"
                onClick={handleShare}
                className="w-10 h-10 rounded-full bg-white/95 dark:bg-black/85 text-neutral-800 dark:text-white border border-neutral-200 dark:border-neutral-700 flex items-center justify-center shadow-sm hover:scale-105 transition-all cursor-pointer"
                aria-label="مشاركة الرابط"
                title={isAr ? 'مشاركة رابط الهدية' : 'Share product link'}
              >
                {copiedLink ? <Check className="h-4 w-4 text-emerald-600" /> : <Share2 className="h-4 w-4" />}
              </button>
            </div>

            {/* Gallery Arrows */}
            {imagesList.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setCustomSelectedImage(null);
                    setCurrentImageIndex((i) => (i === 0 ? imagesList.length - 1 : i - 1));
                  }}
                  className="absolute start-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/90 dark:bg-black/85 text-neutral-900 dark:text-white border border-neutral-200 dark:border-neutral-700 flex items-center justify-center hover:bg-white dark:hover:bg-neutral-900 transition-colors shadow-sm cursor-pointer"
                  aria-label="الصورة السابقة"
                >
                  <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCustomSelectedImage(null);
                    setCurrentImageIndex((i) => (i === imagesList.length - 1 ? 0 : i + 1));
                  }}
                  className="absolute end-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/90 dark:bg-black/85 text-neutral-900 dark:text-white border border-neutral-200 dark:border-neutral-700 flex items-center justify-center hover:bg-white dark:hover:bg-neutral-900 transition-colors shadow-sm cursor-pointer"
                  aria-label="الصورة التالية"
                >
                  <ChevronRight className="h-4 w-4 rtl:rotate-180" />
                </button>
              </>
            )}
          </div>

          {/* Thumbnails */}
          {imagesList.length > 1 && (
            <div className="flex gap-2.5 overflow-x-auto pb-1 scrollbar-hide">
              {imagesList.map((url, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    setCustomSelectedImage(null);
                    setCurrentImageIndex(i);
                  }}
                  className={cn(
                    'relative flex-shrink-0 w-20 h-20 rounded-sm overflow-hidden border-2 transition-all cursor-pointer',
                    !customSelectedImage && i === currentImageIndex
                      ? 'border-black dark:border-white opacity-100 ring-1 ring-black dark:ring-white'
                      : 'border-neutral-200 dark:border-neutral-800 opacity-65 hover:opacity-100'
                  )}
                >
                  <Image src={url} alt="" fill className="object-cover" />
                </button>
              ))}
            </div>
          )}

          {copiedLink && (
            <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400 text-center">
              ✓ {isAr ? 'تم نسخ رابط المنتج — جاهز للمشاركة!' : 'Product link copied!'}
            </p>
          )}
        </div>

        {/* ============================================================
            PRODUCT INFO & ORDERING COLUMN
           ============================================================ */}
        <div className="space-y-6">
          {/* Title & Short Description */}
          <div className="space-y-2.5">
            <h1 className="text-2xl sm:text-3xl font-black text-neutral-950 dark:text-white leading-snug tracking-tight">
              {name}
            </h1>
            {shortDescription && (
              <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                {shortDescription}
              </p>
            )}
          </div>

          {/* Price Bar */}
          <div className="flex flex-wrap items-baseline gap-3 pb-5 border-b border-neutral-200 dark:border-neutral-800">
            <span className="text-3xl font-black text-neutral-950 dark:text-white">
              {formatPrice(unitPrice, 'EGP', locale)}
            </span>
            {hasDiscount && unitPrice === basePriceToUse && (
              <>
                <span className="text-base text-neutral-400 dark:text-neutral-500 line-through font-semibold">
                  {formatPrice(product.basePrice, 'EGP', locale)}
                </span>
                <span className="text-xs font-black px-2 py-0.5 rounded-xs bg-red-600 text-white">
                  {isAr ? `وفّر ${discountPct}%` : `SAVE ${discountPct}%`}
                </span>
              </>
            )}
            <span className="text-xs text-neutral-500 dark:text-neutral-400 ms-auto font-medium">
              {isAr ? 'جودة مضمونة وتغليف شيك' : 'Guaranteed quality & stylish packaging'}
            </span>
          </div>

          {/* Live Viewers Urgency Counter ("يشاهد هذا المنتج حالياً") */}
          <LiveViewersBadge
            productId={product.id}
            productEnabled={product.showLiveViewers !== false}
            locale={locale}
          />

          {/* See Product in Real Life ("شوف المنتج على الطبيعة") */}
          {Array.isArray(product.socialVideos) && product.socialVideos.filter((v) => v?.url?.trim()).length > 0 && (
            <div className="p-4 rounded-md border border-neutral-200 dark:border-neutral-800 bg-neutral-50/80 dark:bg-[#151515] space-y-3">
              <div className="flex items-center gap-2">
                <PlayCircle className="h-4 w-4 text-neutral-900 dark:text-white flex-shrink-0" />
                <span className="text-xs sm:text-sm font-black text-neutral-950 dark:text-white">
                  {isAr ? 'شوف المنتج على الطبيعة' : 'See It in Real Life'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {product.socialVideos
                  .filter((v) => v?.url?.trim())
                  .map((vid, idx) => {
                    const href = /^https?:\/\//i.test(vid.url.trim())
                      ? vid.url.trim()
                      : `https://${vid.url.trim()}`;

                    if (vid.platform === 'facebook') {
                      return (
                        <a
                          key={vid.id || `fb-${idx}`}
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-sm border border-[#1877F2]/30 bg-[#1877F2]/10 hover:bg-[#1877F2] text-[#1877F2] hover:text-white text-xs font-extrabold transition-all shadow-2xs"
                          aria-label={isAr ? 'فيديو على فيسبوك' : 'Watch on Facebook'}
                        >
                          <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current shrink-0" aria-hidden="true">
                            <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                          </svg>
                          <span>{isAr ? 'فيسبوك' : 'Facebook'}</span>
                          <ExternalLink className="h-3 w-3 opacity-70" />
                        </a>
                      );
                    }

                    if (vid.platform === 'instagram') {
                      return (
                        <a
                          key={vid.id || `ig-${idx}`}
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-sm border border-pink-500/30 bg-gradient-to-r from-pink-500/10 via-rose-500/10 to-amber-500/10 hover:from-pink-600 hover:via-rose-600 hover:to-amber-500 text-pink-600 dark:text-pink-400 hover:text-white text-xs font-extrabold transition-all shadow-2xs"
                          aria-label={isAr ? 'فيديو على انستجرام' : 'Watch on Instagram'}
                        >
                          <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current shrink-0" aria-hidden="true">
                            <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
                          </svg>
                          <span>{isAr ? 'انستجرام' : 'Instagram'}</span>
                          <ExternalLink className="h-3 w-3 opacity-70" />
                        </a>
                      );
                    }

                    return (
                      <a
                        key={vid.id || `tt-${idx}`}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-sm border border-neutral-900/25 dark:border-white/25 bg-neutral-900/5 dark:bg-white/10 hover:bg-neutral-950 hover:text-white dark:hover:bg-white dark:hover:text-black text-neutral-900 dark:text-white text-xs font-extrabold transition-all shadow-2xs"
                        aria-label={isAr ? 'فيديو على تيك توك' : 'Watch on TikTok'}
                      >
                        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current shrink-0" aria-hidden="true">
                          <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.24 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" />
                        </svg>
                        <span>{isAr ? 'تيك توك' : 'TikTok'}</span>
                        <ExternalLink className="h-3 w-3 opacity-70" />
                      </a>
                    );
                  })}
              </div>
            </div>
          )}

          {/* Printable / Engravable Info Banner */}
          {(isPrintable || isEngravable) && (
            <div className="p-4 rounded-md border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#161616] space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-extrabold text-neutral-900 dark:text-white">
                <Info className="h-4 w-4" />
                <span>{isAr ? 'المنتج ده تقدر تخصصه على ذوقك' : 'Customizable to Your Taste'}</span>
              </div>
              <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                {isAr
                  ? `في خطوة إتمام الطلب هنطلب منك تبعتلنا ${isPrintable ? `صور الطباعة (لحد ${maxPhotosAllowed} صور)` : ''}${isPrintable && isEngravable ? ' و ' : ''}${isEngravable ? 'الكلام أو الاسم اللي حابب يتحفر' : ''} بكل سهولة.`
                  : `You'll upload your ${isPrintable ? `photos (up to ${maxPhotosAllowed})` : ''}${isPrintable && isEngravable ? ' and ' : ''}${isEngravable ? 'engraving text' : ''} during checkout.`}
              </p>
            </div>
          )}

          {/* Validation Alert Banner when customer tries to order without selecting required options */}
          {missingLabels.length > 0 && (
            <div className="p-3.5 rounded-md bg-red-50 dark:bg-red-950/30 border border-red-300 dark:border-red-800 flex items-start gap-2.5 animate-in fade-in">
              <AlertCircle className="h-4 w-4 text-red-600 dark:text-red-400 flex-shrink-0 mt-0.5" />
              <p className="text-xs sm:text-sm font-bold text-red-700 dark:text-red-300 leading-relaxed">
                {isAr
                  ? `من فضلك اختار (${missingLabels.join('، ')}) الأول عشان نجهزلك طلبك صح!`
                  : `Please select (${missingLabels.join(', ')}) before adding to your bag.`}
              </p>
            </div>
          )}

          {/* DYNAMIC MANDATORY VARIANT SECTIONS */}
          {variantSections.length > 0 && (
            <div className="space-y-5">
              {variantSections.map((sec) => {
                const Icon = sec.icon;
                const isMissing = missingKeys.includes(sec.key);
                const hasAnyImage = sec.items.some((item) => !!item.imageUrl);

                return (
                  <div
                    key={sec.key}
                    id={`variant-group-${sec.key}`}
                    className={cn(
                      'p-4 rounded-md border transition-all space-y-3',
                      isMissing
                        ? 'border-red-500 bg-red-50/40 dark:bg-red-950/15 ring-1 ring-red-500/40'
                        : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-[#151515]'
                    )}
                  >
                    {/* Section Label & Required/Selected Pill */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-black text-neutral-950 dark:text-white flex items-center gap-2">
                        <Icon className="h-4 w-4" />
                        <span>{sec.label}</span>
                      </span>

                      {sec.selectedValue ? (
                        <span className="inline-flex items-center gap-1 text-xs font-extrabold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                          <Check className="h-3 w-3" />
                          <span>{sec.selectedValue}</span>
                        </span>
                      ) : sec.items.length > 1 ? (
                        <span
                          className={cn(
                            'text-[11px] font-bold px-2.5 py-0.5 rounded-full',
                            isMissing
                              ? 'bg-red-600 text-white'
                              : 'bg-neutral-200/80 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300'
                          )}
                        >
                          {isAr ? 'مطلوب اختيار *' : 'Required *'}
                        </span>
                      ) : null}
                    </div>

                    {/* Options Rendering: Visual Image Cards if images exist, or Sleek Pills if text-only */}
                    {hasAnyImage ? (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        {sec.items.map((item, i) => {
                          const isSelected = sec.selectedValue === item.name;
                          const hasCustomPrice = !!(item.price && item.price > 0);
                          const displayItemPrice = hasCustomPrice ? item.price! : basePriceToUse;

                          return (
                            <button
                              key={item.id || i}
                              type="button"
                              onClick={() => sec.onSelect(item)}
                              className={cn(
                                'flex items-center gap-2.5 p-2 rounded-sm border-2 text-start transition-all cursor-pointer active:scale-[0.98]',
                                isSelected
                                  ? 'border-black dark:border-white bg-white dark:bg-neutral-900 shadow-sm'
                                  : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/60 hover:border-neutral-400 dark:hover:border-neutral-600'
                              )}
                            >
                              {item.imageUrl ? (
                                <div className="relative w-11 h-11 rounded-xs overflow-hidden flex-shrink-0 border border-neutral-200 dark:border-neutral-700">
                                  <Image src={item.imageUrl} alt={item.name} fill className="object-cover" />
                                </div>
                              ) : (
                                <div className="w-11 h-11 rounded-xs bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center flex-shrink-0 text-neutral-400">
                                  <Icon className="h-4 w-4" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-extrabold text-neutral-950 dark:text-white truncate">
                                  {item.name}
                                </p>
                                {hasCustomPrice && (
                                  <p className="text-[11px] font-bold text-neutral-600 dark:text-neutral-400 mt-0.5">
                                    {formatPrice(displayItemPrice, 'EGP', locale)}
                                  </p>
                                )}
                              </div>
                              {isSelected && (
                                <div className="w-5 h-5 rounded-full bg-black text-white dark:bg-white dark:text-black flex items-center justify-center flex-shrink-0">
                                  <Check className="h-3 w-3" />
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {sec.items.map((item, i) => {
                          const isSelected = sec.selectedValue === item.name;
                          const hasCustomPrice = !!(item.price && item.price > 0);
                          return (
                            <button
                              key={item.id || i}
                              type="button"
                              onClick={() => sec.onSelect(item)}
                              className={cn(
                                'px-4 py-2.5 rounded-sm border-2 text-xs sm:text-sm font-extrabold transition-all cursor-pointer active:scale-[0.98] inline-flex items-center gap-2',
                                isSelected
                                  ? 'border-black bg-black text-white dark:border-white dark:bg-white dark:text-black shadow-xs'
                                  : 'border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 hover:border-black/60 dark:hover:border-white/60'
                              )}
                            >
                              <span>{item.name}</span>
                              {hasCustomPrice && (
                                <span
                                  className={cn(
                                    'text-[11px] font-bold px-1.5 py-0.5 rounded-xs',
                                    isSelected
                                      ? 'bg-white/20 text-white dark:bg-black/15 dark:text-black'
                                      : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400'
                                  )}
                                >
                                  {formatPrice(item.price!, 'EGP', locale)}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Material / Option Details Displayed Underneath */}
                    {(() => {
                      const activeItem =
                        sec.items.find((i) => i.name === sec.selectedValue) ||
                        (sec.items.length === 1 ? sec.items[0] : undefined);

                      if (activeItem?.details?.trim()) {
                        return (
                          <div className="pt-2.5 mt-1 border-t border-neutral-200/80 dark:border-neutral-800 flex items-start gap-2">
                            <Info className="h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400 flex-shrink-0 mt-0.5" />
                            <p className="text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed">
                              <span className="font-extrabold text-neutral-950 dark:text-white">
                                {sec.key === 'material'
                                  ? isAr
                                    ? `تفاصيل الخامة (${activeItem.name}): `
                                    : `Material Details (${activeItem.name}): `
                                  : `${activeItem.name}: `}
                              </span>
                              {activeItem.details.trim()}
                            </p>
                          </div>
                        );
                      }

                      // If multiple materials exist and none is chosen yet, display details of those that have details to help customer choose
                      const itemsWithDetails = sec.items.filter((i) => i.details?.trim());
                      if (!sec.selectedValue && itemsWithDetails.length > 0) {
                        return (
                          <div className="pt-2.5 mt-1 border-t border-neutral-200/80 dark:border-neutral-800 space-y-1.5">
                            {itemsWithDetails.map((item, idx) => (
                              <div key={item.id || idx} className="flex items-start gap-2">
                                <Info className="h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400 flex-shrink-0 mt-0.5" />
                                <p className="text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed">
                                  <span className="font-extrabold text-neutral-950 dark:text-white">
                                    {item.name}:{' '}
                                  </span>
                                  {item.details!.trim()}
                                </p>
                              </div>
                            ))}
                          </div>
                        );
                      }

                      return null;
                    })()}
                  </div>
                );
              })}
            </div>
          )}

          {/* Quantity + Premium Ordering CTAs */}
          <div className="space-y-3 pt-2">
            <div className="flex items-center gap-3">
              {/* Qty Counter */}
              <div className="flex items-center border border-neutral-300 dark:border-neutral-700 rounded-sm bg-white dark:bg-[#1A1A1A] h-12">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="w-10 h-full flex items-center justify-center text-base font-bold text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                  aria-label="تقليل الكمية"
                >
                  −
                </button>
                <span className="w-10 text-center text-sm font-black text-neutral-900 dark:text-white">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => q + 1)}
                  className="w-10 h-full flex items-center justify-center text-base font-bold text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                  aria-label="زيادة الكمية"
                >
                  +
                </button>
              </div>

              {/* Add to Cart */}
              <Button
                variant="primary"
                size="lg"
                fullWidth
                onClick={handleAddToCart}
                leftIcon={addedToCart ? <Check className="h-4 w-4" /> : <ShoppingBag className="h-4 w-4" />}
                className={cn(
                  'h-12 flex-1 font-extrabold text-sm transition-all',
                  addedToCart && 'bg-emerald-600 hover:bg-emerald-700 text-white'
                )}
              >
                {addedToCart
                  ? isAr ? 'اتضافت للسلة بنجاح ✓' : 'Added to Cart ✓'
                  : isAr
                  ? `ضيف للسلة (${formatPrice(totalPrice, 'EGP', locale)})`
                  : `Add to Cart (${formatPrice(totalPrice, 'EGP', locale)})`}
              </Button>
            </div>

            {/* Direct Order Now CTA */}
            <Button
              variant="outline"
              size="lg"
              fullWidth
              onClick={handleBuyNow}
              leftIcon={<Zap className="h-4 w-4" />}
              className="h-12 font-extrabold border-2 border-neutral-900 dark:border-white text-neutral-950 dark:text-white hover:bg-neutral-900 hover:text-white dark:hover:bg-white dark:hover:text-black transition-all"
            >
              {isAr ? 'اطلب دلوقتي على طول' : 'Order Now'}
            </Button>

            {/* Post-Add Quick Go To Cart Banner */}
            {addedToCart && (
              <div className="p-3.5 rounded-sm bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between gap-3 animate-in fade-in">
                <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  {isAr ? 'المنتج اتضاف للسلة وجاهز للطلب!' : 'Item added to your shopping bag!'}
                </span>
                <Link
                  href={`/${locale}/cart`}
                  className="inline-flex items-center gap-1 text-xs font-black text-emerald-900 dark:text-emerald-200 underline underline-offset-4"
                >
                  <span>{isAr ? 'افتح السلة' : 'View Cart'}</span>
                  <ArrowLeft className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}
          </div>

          {/* Trust Guarantees */}
          <div className="grid grid-cols-2 gap-3 pt-4 border-t border-neutral-200 dark:border-neutral-800 text-xs text-neutral-600 dark:text-neutral-400">
            <div className="flex items-center gap-2.5">
              <Truck className="h-4 w-4 text-neutral-900 dark:text-white flex-shrink-0" />
              <span>{isAr ? 'توصيل سريع لكل محافظات مصر' : 'Fast Delivery across Egypt'}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4 text-neutral-900 dark:text-white flex-shrink-0" />
              <span>{isAr ? 'تغليف فخم وضمان استبدال فوري' : 'Luxury wrapping & instant guarantee'}</span>
            </div>
          </div>

          {/* TABBED INFORMATION (Description & Box Contents) */}
          <div className="pt-6 border-t border-neutral-200 dark:border-neutral-800 space-y-4">
            <div className="flex border-b border-neutral-200 dark:border-neutral-800">
              <button
                type="button"
                onClick={() => setActiveTab('details')}
                className={cn(
                  'pb-3 text-xs sm:text-sm font-extrabold transition-colors border-b-2 -mb-[1px] cursor-pointer',
                  activeTab === 'details'
                    ? 'border-black text-black dark:border-white dark:text-white'
                    : 'border-transparent text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'
                )}
              >
                {isAr ? 'تفاصيل المنتج' : 'Product Details'}
              </button>
              {hasBoxContents && (
                <button
                  type="button"
                  onClick={() => setActiveTab('contents')}
                  className={cn(
                    'pb-3 ms-6 text-xs sm:text-sm font-extrabold transition-colors border-b-2 -mb-[1px] cursor-pointer',
                    activeTab === 'contents'
                      ? 'border-black text-black dark:border-white dark:text-white'
                      : 'border-transparent text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'
                  )}
                >
                  {isAr ? `محتويات البوكس (${product.boxContents!.length})` : `Box Contents (${product.boxContents!.length})`}
                </button>
              )}
            </div>

            {activeTab === 'details' && (
              <div className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed whitespace-pre-line">
                {description || (isAr ? 'منتج مميز بخامة ممتازة وتغليف شيك يوصلك لحد باب البيت.' : 'Crafted with premium materials and attention to detail.')}
              </div>
            )}

            {activeTab === 'contents' && hasBoxContents && (
              <div className="space-y-3">
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {isAr ? 'البوكس ده فيه كل الحاجات الحلوة دي متنسقة جوه علبة شيك:' : 'This box includes all the following curated items:'}
                </p>
                <div className="divide-y divide-neutral-100 dark:divide-neutral-800 border border-neutral-200 dark:border-neutral-800 rounded-sm">
                  {product.boxContents!.map((item, idx) => {
                    const itemName = typeof item.name === 'object' ? item.name[locale] || item.name.ar : item.name;
                    return (
                      <div key={item.id || idx} className="p-3 flex items-center justify-between gap-3 text-xs sm:text-sm">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-5 text-neutral-400 font-bold flex-shrink-0">{idx + 1}.</span>
                          {item.imageUrl ? (
                            <div className="relative w-12 h-12 rounded-xs overflow-hidden border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 flex-shrink-0">
                              <Image src={item.imageUrl} alt={itemName} fill className="object-cover" />
                            </div>
                          ) : (
                            <div className="w-12 h-12 rounded-xs bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center flex-shrink-0 text-neutral-400">
                              <Gift className="h-4 w-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <span className="font-bold text-neutral-900 dark:text-white block truncate">
                              {itemName}
                            </span>
                            {item.description && (
                              <span className="text-[11px] text-neutral-500 block truncate">
                                {typeof item.description === 'object' ? item.description[locale] || item.description.ar : item.description}
                              </span>
                            )}
                          </div>
                        </div>
                        <span className="text-xs font-extrabold px-2.5 py-1 rounded-xs bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 flex-shrink-0">
                          × {item.quantity}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Product Reviews Section */}
      <ProductReviews product={product} locale={locale} />

      {/* Related Products Section */}
      <RelatedProducts products={relatedProducts} locale={locale} />
    </div>
  );
}
