'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { doc, getDoc, collection, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import {
  Heart,
  ShoppingBag,
  Check,
  Gift,
  Package,
  Printer,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Truck,
  Palette,
  Shapes,
  Gem,
  Info,
  Ruler,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useCartStore } from '@/lib/store/cart';
import { useWishlistStore } from '@/lib/store/wishlist';
import { cn, formatPrice, calculateDiscount, t } from '@/lib/utils';
import { ProductReviews } from './product-reviews';
import { RelatedProducts } from './related-products';
import type { Locale, Product, OrderCustomizationSnapshot } from '@/types';

interface ProductDetailProps {
  product: Product | null;
  slug?: string;
  locale: Locale;
  relatedProducts?: Product[];
}

export function ProductDetailClient({ product: initialProduct, slug, locale, relatedProducts = [] }: ProductDetailProps) {
  const isAr = locale === 'ar';
  const [liveProduct, setLiveProduct] = useState<Product | null>(initialProduct);
  const [isClientLoading, setIsClientLoading] = useState(!initialProduct);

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
          setLiveProduct({ ...(directDoc.data() as object), id: directDoc.id } as Product);
          setIsClientLoading(false);
          return;
        }
        const snap = await getDocs(collection(db, 'products'));
        for (const d of snap.docs) {
          const p = d.data() as Product;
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
        <p className="text-xs text-neutral-400">{isAr ? 'جاري تجهيز بيانات المنتج...' : 'Loading product details...'}</p>
      </div>
    );
  }

  if (!liveProduct) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-24 text-center">
        <h1 className="text-xl font-bold text-neutral-900 dark:text-white mb-3">
          {locale === 'ar' ? 'المنتج المطلوب غير متوفر أو تم تعديل الرابط' : 'The requested product was not found'}
        </h1>
        <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-6">
          {locale === 'ar' ? 'يمكنك تصفح أحدث البوكسات وتشكيلات الهدايا في متجرنا' : 'Browse our active collections'}
        </p>
        <Link href={`/${locale}`}>
          <Button variant="outline">{locale === 'ar' ? 'العودة للرئيسية' : 'Back to Home'}</Button>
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
  const isWishlisted = useWishlistStore((state) => state.isInWishlist(product.id));
  const toggleWishlist = useWishlistStore((state) => state.toggleWishlist);
  const [quantity, setQuantity] = useState(1);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [activeTab, setActiveTab] = useState<'details' | 'contents' | 'shipping'>('details');
  const [addedToCart, setAddedToCart] = useState(false);

  // Standard Product Variant choices
  const initialColor = (product.colors && product.colors.length > 0) ? product.colors[0].name : '';
  const initialSize = (product.sizes && product.sizes.length > 0) ? product.sizes[0].name : '';
  const initialShape = (product.shapes && product.shapes.length > 0) ? product.shapes[0].name : '';
  const initialMaterial = (product.materials && product.materials.length > 0) ? product.materials[0].name : '';
  const initialOption = (product.customOptions && product.customOptions.length > 0) ? product.customOptions[0].name : '';

  const [selectedColor, setSelectedColor] = useState(initialColor);
  const [selectedSize, setSelectedSize] = useState(initialSize);
  const [selectedShape, setSelectedShape] = useState(initialShape);
  const [selectedMaterial, setSelectedMaterial] = useState(initialMaterial);
  const [selectedOption, setSelectedOption] = useState(initialOption);
  const [customSelectedImage, setCustomSelectedImage] = useState<string | null>(null);

  const name = t(product.name, locale);
  const description = t(product.description, locale);
  const shortDescription = t(product.shortDescription, locale);
  const hasDiscount = !!product.discountedPrice && product.discountedPrice < product.basePrice;
  const basePriceToUse = hasDiscount ? product.discountedPrice! : product.basePrice;

  // Active selected variation items for dynamic pricing
  const activeColorItem = (product.colors as any[])?.find((c) => c.name === selectedColor);
  const activeSizeItem = (product.sizes as any[])?.find((s) => s.name === selectedSize);
  const activeShapeItem = (product.shapes as any[])?.find((s) => s.name === selectedShape);
  const activeMaterialItem = (product.materials as any[])?.find((m) => m.name === selectedMaterial);
  const activeOptionItem = (product.customOptions as any[])?.find((o) => o.name === selectedOption);

  // Dynamic unit price: use specific price if set (>0), otherwise fallback to basePriceToUse
  let unitPrice = basePriceToUse;
  if (activeColorItem?.price && activeColorItem.price > 0) {
    unitPrice = activeColorItem.price;
  } else if (activeSizeItem?.price && activeSizeItem.price > 0) {
    unitPrice = activeSizeItem.price;
  } else if (activeShapeItem?.price && activeShapeItem.price > 0) {
    unitPrice = activeShapeItem.price;
  } else if (activeMaterialItem?.price && activeMaterialItem.price > 0) {
    unitPrice = activeMaterialItem.price;
  } else if (activeOptionItem?.price && activeOptionItem.price > 0) {
    unitPrice = activeOptionItem.price;
  }

  // Safe image helper
  const imagesList: string[] = (product.images || [])
    .map((img: any) => (typeof img === 'string' ? img : img?.url))
    .filter(Boolean);

  const activeImageSrc = customSelectedImage || imagesList[currentImageIndex] || imagesList[0] || '';

  const isPrintable = !!(product.isPrintable || product.type === 'printed' || (product as any).printedConfig);
  const maxPhotosAllowed = product.maxPhotos || (product as any).maxPhotos || 1;
  const isEngravable = !!(product.isEngravable || product.type === 'engraved' || (product as any).engravedConfig);

  const totalPrice = unitPrice * quantity;

  const handleSelectColor = (c: any) => {
    setSelectedColor(c.name);
    if (c.imageUrl) {
      setCustomSelectedImage(c.imageUrl);
    }
  };

  const handleSelectSize = (s: any) => {
    setSelectedSize(s.name);
    if (s.imageUrl) {
      setCustomSelectedImage(s.imageUrl);
    }
  };

  const handleSelectShape = (s: any) => {
    setSelectedShape(s.name);
    if (s.imageUrl) {
      setCustomSelectedImage(s.imageUrl);
    }
  };

  const handleSelectMaterial = (m: any) => {
    setSelectedMaterial(m.name);
    if (m.imageUrl) {
      setCustomSelectedImage(m.imageUrl);
    }
  };

  const handleSelectOption = (o: any) => {
    setSelectedOption(o.name);
    if (o.imageUrl) {
      setCustomSelectedImage(o.imageUrl);
    }
  };

  // Track product view for customer profile
  useEffect(() => {
    if (!product?.id) return;
    try {
      const prodName = typeof product.name === 'object' ? product.name.ar || product.name.en : String(product.name);
      const viewedItem = {
        productId: product.id,
        productName: prodName,
        productImage: activeImageSrc || '',
        price: unitPrice || product.basePrice,
        viewedAt: new Date().toISOString(),
      };

      // 1. Local storage for fast client aggregation
      const stored = localStorage.getItem('givora_viewed_products');
      let list = stored ? JSON.parse(stored) : [];
      list = [viewedItem, ...list.filter((x: any) => x.productId !== product.id)].slice(0, 30);
      localStorage.setItem('givora_viewed_products', JSON.stringify(list));

      // 2. Sync to Firebase customer doc if authenticated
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
  }, [product.id, activeImageSrc, unitPrice, product.basePrice, product.name]);

  const handleAddToCart = () => {
    const selectedAttributes: Record<string, string> = {};
    if (selectedColor) selectedAttributes[isAr ? 'اللون' : 'Color'] = selectedColor;
    if (selectedSize) selectedAttributes[isAr ? 'المقاس / الحجم' : 'Size'] = selectedSize;
    if (selectedShape) selectedAttributes[isAr ? 'الشكل' : 'Shape'] = selectedShape;
    if (selectedMaterial) selectedAttributes[isAr ? 'الخامة' : 'Material'] = selectedMaterial;
    if (selectedOption) selectedAttributes[isAr ? 'الإضافة / الموديل' : 'Option'] = selectedOption;

    const snapshot: OrderCustomizationSnapshot = {
      productType: product.type,
      isPrintable,
      maxPhotos: isPrintable ? maxPhotosAllowed : undefined,
      isEngravable,
      selectedColor: selectedColor || undefined,
      selectedSize: selectedSize || undefined,
      selectedShape: selectedShape || undefined,
      selectedMaterial: selectedMaterial || undefined,
      selectedAttributes: Object.keys(selectedAttributes).length > 0 ? selectedAttributes : undefined,
    };

    useCartStore.getState().addItem({
      id: `cart_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      productId: product.id,
      productName: product.name,
      productSlug: product.slug,
      productImage: activeImageSrc || undefined,
      productType: product.type,
      unitPrice: unitPrice,
      customizationPrice: 0,
      quantity: quantity,
      customizationSnapshot: snapshot,
    });

    setAddedToCart(true);
    setTimeout(() => setAddedToCart(false), 2500);
  };

  const audienceLabels: Record<string, { ar: string; en: string }> = {
    women: { ar: 'بوكس حريمي', en: "Women's Box" },
    men: { ar: 'بوكس رجالي', en: "Men's Box" },
    couples: { ar: 'بوكس كابلز', en: 'Couples Box' },
    unisex: { ar: 'بوكس هدايا', en: 'Gift Box' },
    kids: { ar: 'بوكس أطفال', en: 'Kids Box' },
    corporate: { ar: 'بوكس شركات', en: 'Corporate Box' },
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 md:py-14">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-14">
        {/* Gallery Section */}
        <div className="space-y-4">
          <div className="relative aspect-square rounded-sm overflow-hidden bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
            {activeImageSrc ? (
              <Image
                src={activeImageSrc}
                alt={name}
                fill
                className="object-cover transition-opacity duration-300"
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
                <span className="text-xs uppercase tracking-widest text-neutral-400">
                  {product.type === 'gift_box' || product.type === 'gift-box'
                    ? (isAr ? 'بوكس هدايا' : 'Gift Box')
                    : (isAr ? 'منتج مميز' : 'Signature Product')}
                </span>
              </div>
            )}

            {imagesList.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => setCurrentImageIndex((i) => Math.max(0, i - 1))}
                  className="absolute start-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-xs bg-white/95 dark:bg-black/95 text-neutral-900 dark:text-white border border-neutral-200 dark:border-neutral-700 flex items-center justify-center hover:bg-white dark:hover:bg-neutral-900 transition-colors shadow-sm"
                  aria-label="Previous image"
                >
                  <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentImageIndex((i) => Math.min(imagesList.length - 1, i + 1))}
                  className="absolute end-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-xs bg-white/95 dark:bg-black/95 text-neutral-900 dark:text-white border border-neutral-200 dark:border-neutral-700 flex items-center justify-center hover:bg-white dark:hover:bg-neutral-900 transition-colors shadow-sm"
                  aria-label="Next image"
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
                    'relative flex-shrink-0 w-20 h-20 rounded-xs overflow-hidden border-2 transition-all cursor-pointer',
                    !customSelectedImage && i === currentImageIndex
                      ? 'border-black dark:border-white opacity-100 ring-1 ring-black dark:ring-white'
                      : 'border-neutral-200 dark:border-neutral-800 opacity-60 hover:opacity-100'
                  )}
                  aria-label={`Thumbnail ${i + 1}`}
                >
                  <Image src={url} alt="" fill className="object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Product Details & Ordering Section */}
        <div className="space-y-6">
          {/* Header Badges */}
          <div className="flex flex-wrap items-center gap-2">
            {product.targetAudience && (
              <span className="text-[11px] font-bold tracking-wider uppercase px-2.5 py-1 bg-black text-white dark:bg-white dark:text-black rounded-xs">
                {audienceLabels[product.targetAudience]?.[locale] || product.targetAudience}
              </span>
            )}
            {product.isBestSeller && (
              <span className="text-[11px] font-semibold tracking-wider uppercase px-2.5 py-0.5 border border-neutral-300 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 rounded-xs">
                {isAr ? 'الأكثر طلباً' : 'Best Seller'}
              </span>
            )}
            {hasDiscount && (
              <span className="text-[11px] font-bold tracking-wider uppercase px-2.5 py-0.5 bg-neutral-900 text-white dark:bg-neutral-100 dark:text-black rounded-xs">
                {calculateDiscount(product.basePrice, product.discountedPrice!)}% {isAr ? 'خصم' : 'OFF'}
              </span>
            )}
          </div>

          {/* Product Title & Subtitle */}
          <div className="space-y-2">
            <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-neutral-950 dark:text-white leading-snug tracking-tight">
              {name}
            </h1>
            {shortDescription && (
              <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                {shortDescription}
              </p>
            )}
          </div>

          {/* Pricing */}
          <div className="flex items-baseline gap-3 pb-4 border-b border-neutral-200 dark:border-neutral-800">
            <span className="text-2xl font-bold text-neutral-950 dark:text-white">
              {formatPrice(unitPrice, 'EGP', locale)}
            </span>
            {hasDiscount && (
              <span className="text-sm text-neutral-400 dark:text-neutral-500 line-through">
                {formatPrice(product.basePrice, 'EGP', locale)}
              </span>
            )}
            <span className="text-xs text-neutral-500 dark:text-neutral-400 ms-auto">
              {isAr ? 'شامل التغليف والضريبة' : 'Includes packaging & VAT'}
            </span>
          </div>

          {/* CUSTOMIZATION INFORMATIVE BANNER (No in-page uploads or text fields) */}
          {(isPrintable || isEngravable) && (
            <div className="p-4 rounded-sm border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#151515] space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-neutral-900 dark:text-white">
                <Info className="h-4 w-4" />
                <span>{isAr ? 'منتج مخصص حسب طلبك' : 'Customized Product'}</span>
              </div>
              <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                {isAr
                  ? `سيُطلب منك إرفاق ${isPrintable ? `صور الطباعة (حتى ${maxPhotosAllowed} صور)` : ''} ${isPrintable && isEngravable ? 'و' : ''} ${isEngravable ? 'نص الحفر المطلوب' : ''} أثناء خطوة إتمام الطلب عند إدخال بيانات الشحن.`
                  : `You will be asked to attach your ${isPrintable ? `photos (up to ${maxPhotosAllowed})` : ''} ${isPrintable && isEngravable ? 'and' : ''} ${isEngravable ? 'engraving text' : ''} during checkout.`}
              </p>
            </div>
          )}

          {/* STANDARD PRODUCT VARIANTS: Colors (Name + Image + Custom Price) */}
          {product.hasColors && product.colors && product.colors.length > 0 && (
            <div className="space-y-2.5">
              <label className="text-xs font-bold text-neutral-900 dark:text-white flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <Palette className="h-3.5 w-3.5" />
                  <span>{isAr ? 'اللون:' : 'Color:'}</span>
                </span>
                {selectedColor && <span className="font-normal text-neutral-500 text-xs">{selectedColor}</span>}
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {product.colors.map((c: any, i: number) => {
                  const isSelected = selectedColor === c.name;
                  const itemPrice = (c.price && c.price > 0) ? c.price : basePriceToUse;
                  const hasCustom = c.price && c.price > 0;
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => handleSelectColor(c)}
                      className={cn(
                        'flex items-center gap-2.5 p-2.5 rounded-sm border text-xs font-bold transition-all text-start cursor-pointer active:scale-[0.98]',
                        isSelected
                          ? 'border-black dark:border-white bg-black/5 dark:bg-white/5 ring-1 ring-black dark:ring-white text-neutral-950 dark:text-white shadow-xs'
                          : 'border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:border-neutral-400'
                      )}
                    >
                      {c.imageUrl ? (
                        <div className="w-10 h-10 rounded-xs overflow-hidden flex-shrink-0 relative border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-900">
                          <Image src={c.imageUrl} alt={c.name} fill className="object-cover" />
                        </div>
                      ) : (
                        <div className="w-10 h-10 rounded-xs bg-neutral-100 dark:bg-neutral-700 flex items-center justify-center flex-shrink-0 text-neutral-400">
                          <Palette className="h-4 w-4 stroke-[1.5]" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-bold leading-tight">{c.name}</p>
                        <p className={cn('text-[11px] mt-0.5', hasCustom ? 'text-black dark:text-white font-extrabold' : 'text-neutral-500 font-normal')}>
                          {formatPrice(itemPrice, 'EGP', locale)}
                        </p>
                      </div>
                      {isSelected && <Check className="h-4 w-4 text-black dark:text-white flex-shrink-0 ms-auto" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* STANDARD PRODUCT VARIANTS: Sizes */}
          {product.hasSizes && product.sizes && product.sizes.length > 0 && (
            <div className="space-y-2.5">
              <label className="text-xs font-bold text-neutral-900 dark:text-white flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <Ruler className="h-3.5 w-3.5" />
                  <span>{isAr ? 'الحجم / المقاس:' : 'Size:'}</span>
                </span>
                {selectedSize && <span className="font-normal text-neutral-500 text-xs">{selectedSize}</span>}
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {product.sizes.map((s: any, i: number) => {
                  const isSelected = selectedSize === s.name;
                  const itemPrice = (s.price && s.price > 0) ? s.price : basePriceToUse;
                  const hasCustom = s.price && s.price > 0;
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => handleSelectSize(s)}
                      className={cn(
                        'flex items-center gap-2.5 p-2.5 rounded-sm border text-xs font-bold transition-all text-start cursor-pointer active:scale-[0.98]',
                        isSelected
                          ? 'border-black dark:border-white bg-black/5 dark:bg-white/5 ring-1 ring-black dark:ring-white text-neutral-950 dark:text-white shadow-xs'
                          : 'border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:border-neutral-400'
                      )}
                    >
                      {s.imageUrl ? (
                        <div className="w-10 h-10 rounded-xs overflow-hidden flex-shrink-0 relative border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-900">
                          <Image src={s.imageUrl} alt={s.name} fill className="object-cover" />
                        </div>
                      ) : (
                        <div className="w-10 h-10 rounded-xs bg-neutral-100 dark:bg-neutral-700 flex items-center justify-center flex-shrink-0 text-neutral-400">
                          <Ruler className="h-4 w-4 stroke-[1.5]" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-bold leading-tight">{s.name}</p>
                        <p className={cn('text-[11px] mt-0.5', hasCustom ? 'text-black dark:text-white font-extrabold' : 'text-neutral-500 font-normal')}>
                          {formatPrice(itemPrice, 'EGP', locale)}
                        </p>
                      </div>
                      {isSelected && <Check className="h-4 w-4 text-black dark:text-white flex-shrink-0 ms-auto" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* STANDARD PRODUCT VARIANTS: Shapes */}
          {product.hasShapes && product.shapes && product.shapes.length > 0 && (
            <div className="space-y-2.5">
              <label className="text-xs font-bold text-neutral-900 dark:text-white flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <Shapes className="h-3.5 w-3.5" />
                  <span>{isAr ? 'الأشكال والموديلات:' : 'Shapes & Styles:'}</span>
                </span>
                {selectedShape && <span className="font-normal text-neutral-500 text-xs">{selectedShape}</span>}
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {product.shapes.map((s: any, i: number) => {
                  const isSelected = selectedShape === s.name;
                  const itemPrice = (s.price && s.price > 0) ? s.price : basePriceToUse;
                  const hasCustom = s.price && s.price > 0;
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => handleSelectShape(s)}
                      className={cn(
                        'flex items-center gap-2.5 p-2.5 rounded-sm border text-xs font-bold transition-all text-start cursor-pointer active:scale-[0.98]',
                        isSelected
                          ? 'border-black dark:border-white bg-black/5 dark:bg-white/5 ring-1 ring-black dark:ring-white text-neutral-950 dark:text-white shadow-xs'
                          : 'border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:border-neutral-400'
                      )}
                    >
                      {s.imageUrl ? (
                        <div className="w-10 h-10 rounded-xs overflow-hidden flex-shrink-0 relative border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-900">
                          <Image src={s.imageUrl} alt={s.name} fill className="object-cover" />
                        </div>
                      ) : (
                        <div className="w-10 h-10 rounded-xs bg-neutral-100 dark:bg-neutral-700 flex items-center justify-center flex-shrink-0 text-neutral-400">
                          <Shapes className="h-4 w-4 stroke-[1.5]" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-bold leading-tight">{s.name}</p>
                        <p className={cn('text-[11px] mt-0.5', hasCustom ? 'text-black dark:text-white font-extrabold' : 'text-neutral-500 font-normal')}>
                          {formatPrice(itemPrice, 'EGP', locale)}
                        </p>
                      </div>
                      {isSelected && <Check className="h-4 w-4 text-black dark:text-white flex-shrink-0 ms-auto" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* STANDARD PRODUCT VARIANTS: Materials */}
          {product.hasMaterials && product.materials && product.materials.length > 0 && (
            <div className="space-y-2.5">
              <label className="text-xs font-bold text-neutral-900 dark:text-white flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <Gem className="h-3.5 w-3.5" />
                  <span>{isAr ? 'الخامة ونوع التصنيع:' : 'Material:'}</span>
                </span>
                {selectedMaterial && <span className="font-normal text-neutral-500 text-xs">{selectedMaterial}</span>}
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {product.materials.map((m: any, i: number) => {
                  const isSelected = selectedMaterial === m.name;
                  const itemPrice = (m.price && m.price > 0) ? m.price : basePriceToUse;
                  const hasCustom = m.price && m.price > 0;
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => handleSelectMaterial(m)}
                      className={cn(
                        'flex items-center gap-2.5 p-2.5 rounded-sm border text-xs font-bold transition-all text-start cursor-pointer active:scale-[0.98]',
                        isSelected
                          ? 'border-black dark:border-white bg-black/5 dark:bg-white/5 ring-1 ring-black dark:ring-white text-neutral-950 dark:text-white shadow-xs'
                          : 'border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:border-neutral-400'
                      )}
                    >
                      {m.imageUrl ? (
                        <div className="w-10 h-10 rounded-xs overflow-hidden flex-shrink-0 relative border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-900">
                          <Image src={m.imageUrl} alt={m.name} fill className="object-cover" />
                        </div>
                      ) : (
                        <div className="w-10 h-10 rounded-xs bg-neutral-100 dark:bg-neutral-700 flex items-center justify-center flex-shrink-0 text-neutral-400">
                          <Gem className="h-4 w-4 stroke-[1.5]" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-bold leading-tight">{m.name}</p>
                        <p className={cn('text-[11px] mt-0.5', hasCustom ? 'text-black dark:text-white font-extrabold' : 'text-neutral-500 font-normal')}>
                          {formatPrice(itemPrice, 'EGP', locale)}
                        </p>
                      </div>
                      {isSelected && <Check className="h-4 w-4 text-black dark:text-white flex-shrink-0 ms-auto" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* STANDARD PRODUCT VARIANTS: General Additions / Options */}
          {product.hasCustomOptions && product.customOptions && product.customOptions.length > 0 && (
            <div className="space-y-2.5">
              <label className="text-xs font-bold text-neutral-900 dark:text-white flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <Package className="h-3.5 w-3.5" />
                  <span>{isAr ? 'الإضافات والموديلات:' : 'Additions & Options:'}</span>
                </span>
                {selectedOption && <span className="font-normal text-neutral-500 text-xs">{selectedOption}</span>}
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {product.customOptions.map((opt: any, i: number) => {
                  const isSelected = selectedOption === opt.name;
                  const itemPrice = (opt.price && opt.price > 0) ? opt.price : basePriceToUse;
                  const hasCustom = opt.price && opt.price > 0;
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => handleSelectOption(opt)}
                      className={cn(
                        'flex items-center gap-2.5 p-2.5 rounded-sm border text-xs font-bold transition-all text-start cursor-pointer active:scale-[0.98]',
                        isSelected
                          ? 'border-black dark:border-white bg-black/5 dark:bg-white/5 ring-1 ring-black dark:ring-white text-neutral-950 dark:text-white shadow-xs'
                          : 'border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:border-neutral-400'
                      )}
                    >
                      {opt.imageUrl ? (
                        <div className="w-10 h-10 rounded-xs overflow-hidden flex-shrink-0 relative border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-900">
                          <Image src={opt.imageUrl} alt={opt.name} fill className="object-cover" />
                        </div>
                      ) : (
                        <div className="w-10 h-10 rounded-xs bg-neutral-100 dark:bg-neutral-700 flex items-center justify-center flex-shrink-0 text-neutral-400">
                          <Package className="h-4 w-4 stroke-[1.5]" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-bold leading-tight">{opt.name}</p>
                        <p className={cn('text-[11px] mt-0.5', hasCustom ? 'text-black dark:text-white font-extrabold' : 'text-neutral-500 font-normal')}>
                          {formatPrice(itemPrice, 'EGP', locale)}
                        </p>
                      </div>
                      {isSelected && <Check className="h-4 w-4 text-black dark:text-white flex-shrink-0 ms-auto" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quantity & Add to Cart Controls */}
          <div className="space-y-3 pt-2">
            <div className="flex items-center gap-3">
              {/* Qty Counter */}
              <div className="flex items-center border border-neutral-200 dark:border-neutral-700 rounded-sm bg-white dark:bg-[#1A1A1A] h-11">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="w-9 h-full flex items-center justify-center text-sm font-bold text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  aria-label="Decrease quantity"
                >
                  -
                </button>
                <span className="w-10 text-center text-xs font-bold text-neutral-900 dark:text-white">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => q + 1)}
                  className="w-9 h-full flex items-center justify-center text-sm font-bold text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  aria-label="Increase quantity"
                >
                  +
                </button>
              </div>

              {/* Add to Cart CTA */}
              <Button
                variant="primary"
                size="lg"
                fullWidth
                onClick={handleAddToCart}
                leftIcon={<ShoppingBag className="h-4 w-4" />}
                className="h-11 flex-1 font-semibold"
              >
                {addedToCart
                  ? (isAr ? 'تمت الإضافة للسلة' : 'Added to Cart')
                  : (isAr ? `أضف إلى السلة (${formatPrice(totalPrice, 'EGP', locale)})` : `Add to Cart (${formatPrice(totalPrice, 'EGP', locale)})`)}
              </Button>

              {/* Wishlist Icon */}
              <button
                type="button"
                onClick={() => toggleWishlist(product.id)}
                className="w-11 h-11 flex-shrink-0 rounded-sm border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1A1A1A] text-neutral-800 dark:text-neutral-200 flex items-center justify-center hover:border-black dark:hover:border-white transition-colors"
                aria-label="Wishlist"
              >
                <Heart className="h-4 w-4" fill={isWishlisted ? 'currentColor' : 'none'} />
              </button>
            </div>
          </div>

          {/* Trust Guarantees */}
          <div className="grid grid-cols-2 gap-3 pt-4 border-t border-neutral-200 dark:border-neutral-800 text-xs text-neutral-600 dark:text-neutral-400">
            <div className="flex items-center gap-2">
              <Truck className="h-4 w-4 text-neutral-900 dark:text-white flex-shrink-0" />
              <span>{isAr ? 'شحن لجميع المحافظات خلال 24-48 ساعة' : 'Fast Delivery across Egypt'}</span>
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-neutral-900 dark:text-white flex-shrink-0" />
              <span>{isAr ? 'معاينة مجانية وتغليف آمن للشحن' : 'Safe packaging & Inspection on arrival'}</span>
            </div>
          </div>

          {/* TABBED INFORMATION (Description & Box Contents) */}
          <div className="pt-6 border-t border-neutral-200 dark:border-neutral-800 space-y-4">
            <div className="flex border-b border-neutral-200 dark:border-neutral-800">
              <button
                type="button"
                onClick={() => setActiveTab('details')}
                className={cn(
                  'pb-3 text-xs font-bold uppercase tracking-wider transition-colors border-b-2 -mb-[1px]',
                  activeTab === 'details'
                    ? 'border-black text-black dark:border-white dark:text-white'
                    : 'border-transparent text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'
                )}
              >
                {isAr ? 'تفاصيل المنتج' : 'Details'}
              </button>
              {(product.type === 'gift_box' || product.type === 'gift-box' || (product.boxContents && product.boxContents.length > 0)) && (
                <button
                  type="button"
                  onClick={() => setActiveTab('contents')}
                  className={cn(
                    'pb-3 ms-6 text-xs font-bold uppercase tracking-wider transition-colors border-b-2 -mb-[1px]',
                    activeTab === 'contents'
                      ? 'border-black text-black dark:border-white dark:text-white'
                      : 'border-transparent text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'
                  )}
                >
                  {isAr ? 'محتويات البوكس' : 'Included Contents'}
                </button>
              )}
            </div>

            {activeTab === 'details' && (
              <div className="text-xs sm:text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed space-y-2">
                <p>{description || (isAr ? 'منتج مميز تم إعداده وتغليفه بعناية فائقة.' : 'Crafted with premium materials and exquisite attention to detail.')}</p>
              </div>
            )}

            {activeTab === 'contents' && (
              <div className="space-y-3">
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {isAr ? 'يحتوي هذا البوكس على المكونات التالية داخل علبة هدايا أنيقة:' : 'This box includes all the following items inside elegant gift packaging:'}
                </p>
                <div className="divide-y divide-neutral-100 dark:divide-neutral-800 border border-neutral-200 dark:border-neutral-800 rounded-sm">
                  {(product.boxContents && product.boxContents.length > 0) ? (
                    product.boxContents.map((item, idx) => (
                      <div key={item.id || idx} className="p-3 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-4 text-neutral-400 font-bold flex-shrink-0">{idx + 1}.</span>
                          {item.imageUrl ? (
                            <div className="relative w-10 h-10 rounded-xs overflow-hidden border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 flex-shrink-0">
                              <Image src={item.imageUrl} alt="" fill className="object-cover" />
                            </div>
                          ) : (
                            <div className="w-10 h-10 rounded-xs bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center flex-shrink-0 text-neutral-400">
                              <Gift className="h-4 w-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <span className="font-bold text-neutral-900 dark:text-white block truncate">
                              {typeof item.name === 'object' ? item.name[locale] || item.name.ar : item.name}
                            </span>
                            {item.description && (
                              <span className="text-[11px] text-neutral-500 block truncate">
                                {typeof item.description === 'object' ? item.description[locale] || item.description.ar : item.description}
                              </span>
                            )}
                          </div>
                        </div>
                        <span className="text-xs font-bold px-2 py-0.5 rounded-xs bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 flex-shrink-0">
                          × {item.quantity}
                        </span>
                      </div>
                    ))
                  ) : (
                    [
                      { name: isAr ? 'ورد دائم (Eternal Rose)' : 'Eternal Preserved Rose', qty: 1 },
                      { name: isAr ? 'سلسلة فضة عيار 925' : '925 Silver Necklace', qty: 1 },
                      { name: isAr ? 'شوكولاتة مميزة' : 'Chocolate Truffles', qty: 1 },
                      { name: isAr ? 'كارت إهداء بالرسالة المخصصة' : 'Custom Gift Card', qty: 1 },
                    ].map((item, idx) => (
                      <div key={idx} className="p-3 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <span className="w-4 text-neutral-400">{idx + 1}.</span>
                          <span className="font-semibold text-neutral-900 dark:text-white">{item.name}</span>
                        </div>
                        <span className="text-neutral-500 dark:text-neutral-400">× {item.qty}</span>
                      </div>
                    ))
                  )}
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
