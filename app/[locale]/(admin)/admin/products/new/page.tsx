'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  ArrowRight,
  Gift,
  Package,
  Plus,
  Trash2,
  Check,
  Search,
  SlidersHorizontal,
  Star,
  CheckCircle2,
  DollarSign,
  Layers,
  Eye,
  Info,
  Tag,
  Barcode,
  TrendingUp,
  Image as ImageIcon,
  ChevronLeft,
  ChevronRight,
  Palette,
  Shapes,
  Gem,
  Printer,
  Sparkles,
  X,
  Upload,
  Ruler,
} from 'lucide-react';
import { collection, doc, setDoc, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getMainCategories, DEFAULT_MAIN_CATEGORIES } from '@/lib/firebase/categories';
import type { MainCategoryConfig } from '@/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { ImageKitUploader, UploadedMediaItem } from '@/components/admin/media/imagekit-uploader';
import { uploadToImageKit } from '@/lib/imagekit/service';
import { formatPrice, cn } from '@/lib/utils';
import type {
  Locale,
  GiftBoxAudience,
  GiftBoxItem,
  ProductVariationItem,
} from '@/types';

interface RealCatalogOption {
  id: string;
  nameAr: string;
  price: number;
  image?: string;
}

interface CategoryOption {
  id: string;
  nameAr: string;
  mainCategory: string;
}

export default function NewProductWorkflowPage() {
  const isAr = true;
  const locale: Locale = 'ar';

  // 0. التبويب النشط
  const [activeTab, setActiveTab] = useState<'basic' | 'media' | 'pricing' | 'customization' | 'seo'>('basic');

  // 1. مسار ونوع المنتج: بوكس أو منتج عادي فقط
  const [selectedType, setSelectedType] = useState<'gift_box' | 'standard'>('gift_box');

  // 2. المعلومات الأساسية (باللغة العربية فقط - والترجمة بالخلفية تلقائياً)
  const [nameAr, setNameAr] = useState('');
  const [shortDescAr, setShortDescAr] = useState('');
  const [fullDescAr, setFullDescAr] = useState('');

  // 3. التسعير والمخزون وحساب الأرباح
  const [basePrice, setBasePrice] = useState('');
  const [discountedPrice, setDiscountedPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [sku, setSku] = useState('');
  const [inventory, setInventory] = useState('20');
  const [lowStockAlert, setLowStockAlert] = useState('5');

  // 4. التصنيف والشارات التسويقية
  const [availableMainCats, setAvailableMainCats] = useState<MainCategoryConfig[]>(DEFAULT_MAIN_CATEGORIES);
  const [mainCategory, setMainCategory] = useState<string>('gift-boxes');
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [categoriesList, setCategoriesList] = useState<CategoryOption[]>([]);
  const [isBestSeller, setIsBestSeller] = useState(false);
  const [isNewArrival, setIsNewArrival] = useState(true);
  const [isFeaturedHome, setIsFeaturedHome] = useState(false);
  const [status, setStatus] = useState<'published' | 'draft'>('published');

  // 5. معرض الصور والوسائط (ImageKit)
  const [uploadedMedia, setUploadedMedia] = useState<
    Array<{ url: string; fileId: string; name: string; fileType?: string; isCover?: boolean }>
  >([]);

  // 6. مسار البوكسات
  const [targetAudience, setTargetAudience] = useState<GiftBoxAudience>('women');
  const [boxContents, setBoxContents] = useState<GiftBoxItem[]>([]);
  const [catalogOptions, setCatalogOptions] = useState<RealCatalogOption[]>([]);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [extItemName, setExtItemName] = useState('');
  const [extItemQty, setExtItemQty] = useState('1');
  const [extItemDesc, setExtItemDesc] = useState('');
  const [extItemImage, setExtItemImage] = useState('');
  const [isUploadingExtImg, setIsUploadingExtImg] = useState(false);

  // 7. خيارات المنتج العادي: ألوان، أحجام ومقاسات، أشكال، خامات، إضافات
  const [hasColors, setHasColors] = useState(false);
  const [colors, setColors] = useState<ProductVariationItem[]>([]);
  const [newColorName, setNewColorName] = useState('');
  const [newColorPrice, setNewColorPrice] = useState('');
  const [newColorImage, setNewColorImage] = useState('');
  const [isUploadingColorImg, setIsUploadingColorImg] = useState(false);

  const [hasSizes, setHasSizes] = useState(false);
  const [sizes, setSizes] = useState<ProductVariationItem[]>([]);
  const [newSizeName, setNewSizeName] = useState('');
  const [newSizePrice, setNewSizePrice] = useState('');
  const [newSizeImage, setNewSizeImage] = useState('');
  const [isUploadingSizeImg, setIsUploadingSizeImg] = useState(false);

  const [hasShapes, setHasShapes] = useState(false);
  const [shapes, setShapes] = useState<ProductVariationItem[]>([]);
  const [newShapeName, setNewShapeName] = useState('');
  const [newShapePrice, setNewShapePrice] = useState('');
  const [newShapeImage, setNewShapeImage] = useState('');
  const [isUploadingShapeImg, setIsUploadingShapeImg] = useState(false);

  const [hasMaterials, setHasMaterials] = useState(false);
  const [materials, setMaterials] = useState<ProductVariationItem[]>([]);
  const [newMaterialName, setNewMaterialName] = useState('');
  const [newMaterialPrice, setNewMaterialPrice] = useState('');
  const [newMaterialImage, setNewMaterialImage] = useState('');
  const [isUploadingMaterialImg, setIsUploadingMaterialImg] = useState(false);

  const [hasCustomOptions, setHasCustomOptions] = useState(false);
  const [customOptions, setCustomOptions] = useState<ProductVariationItem[]>([]);
  const [newOptionName, setNewOptionName] = useState('');
  const [newOptionPrice, setNewOptionPrice] = useState('');
  const [newOptionImage, setNewOptionImage] = useState('');
  const [isUploadingOptionImg, setIsUploadingOptionImg] = useState(false);

  // 8. إمكانية التخصيص للمنتج العادي: طباعة وحفر بالليزر
  const [isPrintable, setIsPrintable] = useState(false);
  const [maxPhotos, setMaxPhotos] = useState('1');

  const [isEngravable, setIsEngravable] = useState(false);
  const [engravingCharLimit, setEngravingCharLimit] = useState('40');
  const [allowEngravingDate, setAllowEngravingDate] = useState(true);

  // حالات الحفظ والتقدم
  const [isSaving, setIsSaving] = useState(false);
  const [savedProductId, setSavedProductId] = useState<string | null>(null);

  // جلب الفئات والمنتجات الحالية من قاعدة البيانات
  useEffect(() => {
    async function loadInitialData() {
      try {
        const mainCats = await getMainCategories();
        if (mainCats && mainCats.length > 0) {
          setAvailableMainCats(mainCats);
        }

        const catSnap = await getDocs(collection(db, COLLECTIONS.CATEGORIES));
        const cats: CategoryOption[] = catSnap.docs.map((d) => {
          const data = d.data();
          const pNameAr = typeof data.name === 'object' ? data.name?.ar : data.name || '';
          return { id: d.id, nameAr: pNameAr, mainCategory: data.mainCategory || 'gift-boxes' };
        });
        setCategoriesList(cats);

        const prodSnap = await getDocs(collection(db, COLLECTIONS.PRODUCTS));
        const prods: RealCatalogOption[] = prodSnap.docs.map((d) => {
          const data = d.data();
          const pNameAr = typeof data.name === 'object' ? data.name?.ar : data.name || '';
          const firstImg = data.images?.[0];
          return {
            id: d.id,
            nameAr: pNameAr,
            price: data.basePrice ?? data.price ?? 0,
            image: typeof firstImg === 'string' ? firstImg : firstImg?.url || '',
          };
        });
        setCatalogOptions(prods);
      } catch (err) {
        console.warn('Initial data load:', err);
      }
    }
    loadInitialData();
  }, []);

  // توليد كود الصنف SKU تلقائياً
  const generateAutoSku = () => {
    const prefix = selectedType === 'gift_box' ? 'GIV-BOX' : 'GIV-STD';
    const rand = Math.floor(1000 + Math.random() * 9000);
    setSku(`${prefix}-${rand}`);
  };

  // ترجمة النصوص آلياً في الخلفية
  const translateToEnglish = async (text: string): Promise<string> => {
    if (!text?.trim()) return '';
    try {
      const res = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text.trim(), from: 'ar', to: 'en' }),
      });
      if (res.ok) {
        const json = await res.json();
        return json.translatedText || text.trim();
      }
    } catch (_) {}
    return text.trim();
  };

  // رفع وإدارة الصور
  const handleMediaUpload = (item: UploadedMediaItem) => {
    setUploadedMedia((prev) => {
      const isFirst = prev.length === 0;
      return [
        ...prev,
        {
          url: item.url,
          fileId: item.fileId,
          name: item.name,
          fileType: item.fileType,
          isCover: isFirst,
        },
      ];
    });
  };

  const setCoverImage = (index: number) => {
    setUploadedMedia((prev) =>
      prev.map((item, idx) => ({ ...item, isCover: idx === index }))
    );
  };

  const removeMedia = (index: number) => {
    setUploadedMedia((prev) => {
      const next = prev.filter((_, idx) => idx !== index);
      if (next.length > 0 && !next.some((m) => m.isCover)) {
        next[0].isCover = true;
      }
      return next;
    });
  };

  // محتويات البوكس
  const addExternalItemToBox = () => {
    if (!extItemName.trim()) return;
    const newItem: GiftBoxItem = {
      id: `ext-${Date.now()}`,
      source: 'external',
      name: { ar: extItemName.trim(), en: extItemName.trim() },
      description: extItemDesc ? { ar: extItemDesc.trim(), en: extItemDesc.trim() } : undefined,
      imageUrl: extItemImage.trim() || undefined,
      quantity: parseInt(extItemQty) || 1,
      order: boxContents.length + 1,
    };
    setBoxContents([...boxContents, newItem]);
    setExtItemName('');
    setExtItemQty('1');
    setExtItemDesc('');
    setExtItemImage('');
  };

  const addCatalogProductToBox = (prod: RealCatalogOption) => {
    const newItem: GiftBoxItem = {
      id: `cat-${prod.id}-${Date.now()}`,
      source: 'catalog',
      productId: prod.id,
      name: { ar: prod.nameAr, en: prod.nameAr },
      imageUrl: prod.image || undefined,
      price: prod.price,
      quantity: 1,
      order: boxContents.length + 1,
    };
    setBoxContents([...boxContents, newItem]);
  };

  // إدارة الألوان (اسم وصورة وسعر - بدون كود لون)
  const addColorItem = () => {
    if (!newColorName.trim()) return;
    const priceNum = parseFloat(newColorPrice);
    setColors([
      ...colors,
      {
        id: `color_${Date.now()}`,
        name: newColorName.trim(),
        price: !isNaN(priceNum) && priceNum > 0 ? priceNum : null,
        imageUrl: newColorImage.trim() || undefined,
      },
    ]);
    setNewColorName('');
    setNewColorPrice('');
    setNewColorImage('');
  };

  // إدارة الأحجام والمقاسات
  const addSizeItem = () => {
    if (!newSizeName.trim()) return;
    const priceNum = parseFloat(newSizePrice);
    setSizes([
      ...sizes,
      {
        id: `size_${Date.now()}`,
        name: newSizeName.trim(),
        price: !isNaN(priceNum) && priceNum > 0 ? priceNum : null,
        imageUrl: newSizeImage.trim() || undefined,
      },
    ]);
    setNewSizeName('');
    setNewSizePrice('');
    setNewSizeImage('');
  };

  // رفع مباشر لصورة الخاصية (شكل / خامة / إضافة)
  const handleDirectVariationUpload = async (
    file: File,
    setter: (url: string) => void,
    loadingSetter: (loading: boolean) => void
  ) => {
    loadingSetter(true);
    try {
      const res = await uploadToImageKit(file, '/givora/products/variants', file.name);
      if (res?.url) {
        setter(res.url);
      }
    } catch (err) {
      console.error('Failed to upload variant image:', err);
      alert('فشل رفع صورة الخاصية، برجاء المحاولة مرة أخرى');
    } finally {
      loadingSetter(false);
    }
  };

  // إدارة الأشكال
  const addShapeItem = () => {
    if (!newShapeName.trim()) return;
    const priceNum = parseFloat(newShapePrice);
    setShapes([
      ...shapes,
      {
        id: `shape_${Date.now()}`,
        name: newShapeName.trim(),
        price: !isNaN(priceNum) && priceNum > 0 ? priceNum : null,
        imageUrl: newShapeImage.trim() || undefined,
      },
    ]);
    setNewShapeName('');
    setNewShapePrice('');
    setNewShapeImage('');
  };

  // إدارة الخامات
  const addMaterialItem = () => {
    if (!newMaterialName.trim()) return;
    const priceNum = parseFloat(newMaterialPrice);
    setMaterials([
      ...materials,
      {
        id: `mat_${Date.now()}`,
        name: newMaterialName.trim(),
        price: !isNaN(priceNum) && priceNum > 0 ? priceNum : null,
        imageUrl: newMaterialImage.trim() || undefined,
      },
    ]);
    setNewMaterialName('');
    setNewMaterialPrice('');
    setNewMaterialImage('');
  };

  // إدارة الإضافات والموديلات العامة
  const addCustomOptionItem = () => {
    if (!newOptionName.trim()) return;
    const priceNum = parseFloat(newOptionPrice);
    setCustomOptions([
      ...customOptions,
      {
        id: `opt_${Date.now()}`,
        name: newOptionName.trim(),
        price: !isNaN(priceNum) && priceNum > 0 ? priceNum : null,
        imageUrl: newOptionImage.trim() || undefined,
      },
    ]);
    setNewOptionName('');
    setNewOptionPrice('');
    setNewOptionImage('');
  };

  // الحسابات المالية اللحظية
  const numBase = parseFloat(basePrice) || 0;
  const numDiscount = parseFloat(discountedPrice) || 0;
  const numCost = parseFloat(costPrice) || 0;
  const finalPrice = numDiscount > 0 && numDiscount < numBase ? numDiscount : numBase;
  const profitAmount = finalPrice > 0 && numCost > 0 ? finalPrice - numCost : 0;
  const profitMargin = finalPrice > 0 && numCost > 0 ? Math.round((profitAmount / finalPrice) * 100) : 0;
  const discountPct = numDiscount > 0 && numDiscount < numBase ? Math.round(((numBase - numDiscount) / numBase) * 100) : 0;

  // حفظ المنتج في Firebase
  const handleSaveProduct = async (statusToSet: 'published' | 'draft') => {
    if (!nameAr.trim()) {
      alert('يرجى كتابة اسم المنتج بالعربية');
      return;
    }
    if (!basePrice.trim()) {
      alert('يرجى تحديد سعر البيع');
      return;
    }

    setIsSaving(true);
    try {
      const [nameEn, shortDescEn, fullDescEn] = await Promise.all([
        translateToEnglish(nameAr),
        translateToEnglish(shortDescAr || nameAr),
        translateToEnglish(fullDescAr || shortDescAr || nameAr),
      ]);

      const newId = `prod_${Date.now()}`;
      const slugAr = nameAr.trim().replace(/\s+/g, '-').replace(/[^a-zA-Z0-9\u0621-\u064A-]/g, '');
      const slugEn = (nameEn || 'product')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '') || `item-${Date.now().toString().slice(-4)}`;

      const finalSku = sku.trim() || `GIV-${selectedType === 'gift_box' ? 'BOX' : 'STD'}-${Date.now().toString().slice(-4)}`;

      const badges: string[] = [];
      if (isBestSeller) badges.push('best_seller');
      if (isNewArrival) badges.push('new');
      if (discountPct > 0) badges.push('sale');

      const productPayload: Record<string, any> = {
        id: newId,
        name: { ar: nameAr.trim(), en: nameEn },
        slug: { ar: slugAr, en: slugEn },
        shortDescription: { ar: shortDescAr.trim(), en: shortDescEn },
        description: { ar: fullDescAr.trim(), en: fullDescEn },
        basePrice: numBase,
        discountedPrice: numDiscount > 0 && numDiscount < numBase ? numDiscount : null,
        costPrice: numCost > 0 ? numCost : null,
        sku: finalSku,
        inventory: parseInt(inventory) || 0,
        lowStockAlert: parseInt(lowStockAlert) || 5,
        status: statusToSet,
        isBestSeller,
        isNewArrival,
        isFeatured: isFeaturedHome,
        badges,
        productType: selectedType,
        type: selectedType,
        mainCategory: selectedType === 'gift_box' ? 'gift-boxes' : mainCategory,
        categoryId: selectedCategoryId || null,
        images: uploadedMedia.map((m) => ({
          url: m.url,
          fileId: m.fileId,
          isCover: !!m.isCover,
          alt: { ar: nameAr, en: nameEn },
        })),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      if (selectedType === 'gift_box') {
        productPayload.targetAudience = targetAudience;
        productPayload.boxContents = boxContents;
      } else {
        // Standard Product Options
        productPayload.hasColors = hasColors;
        productPayload.colors = hasColors ? colors : [];

        productPayload.hasSizes = hasSizes;
        productPayload.sizes = hasSizes ? sizes : [];

        productPayload.hasShapes = hasShapes;
        productPayload.shapes = hasShapes ? shapes : [];

        productPayload.hasMaterials = hasMaterials;
        productPayload.materials = hasMaterials ? materials : [];

        productPayload.hasCustomOptions = hasCustomOptions;
        productPayload.customOptions = hasCustomOptions ? customOptions : [];

        // Customization capabilities
        productPayload.isPrintable = isPrintable;
        productPayload.maxPhotos = isPrintable ? Math.max(1, parseInt(maxPhotos) || 1) : 0;

        productPayload.isEngravable = isEngravable;
        productPayload.engravingCharLimit = isEngravable ? Math.max(10, parseInt(engravingCharLimit) || 40) : 0;
        productPayload.allowDate = isEngravable ? allowEngravingDate : false;
      }

      await setDoc(doc(db, COLLECTIONS.PRODUCTS, newId), productPayload);
      setSavedProductId(newId);
    } catch (err) {
      console.error('Failed to save product:', err);
      alert('حدث خطأ أثناء حفظ المنتج، برجاء المحاولة مرة أخرى');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-20">
      {/* Top Sticky Action Bar */}
      <div className="sticky top-0 z-30 bg-white/95 dark:bg-[#111111]/95 backdrop-blur-md py-4 border-b border-[var(--border-color)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)] font-medium mb-1">
            <Link href={`/${locale}/admin`} className="hover:text-[var(--text-main)]">لوحة التحكم</Link>
            <span>/</span>
            <Link href={`/${locale}/admin/products`} className="hover:text-[var(--text-main)]">المنتجات</Link>
            <span>/</span>
            <span className="text-[var(--text-main)] font-bold">إضافة منتج</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-[var(--text-main)]">
            إضافة منتج جديد
          </h1>
        </div>

        <div className="flex items-center gap-2.5">
          <Link href={`/${locale}/admin/products`}>
            <Button variant="outline" size="md">
              إلغاء
            </Button>
          </Link>
          <Button
            variant="outline"
            size="md"
            isLoading={isSaving}
            onClick={() => handleSaveProduct('draft')}
          >
            حفظ كمسودة
          </Button>
          <Button
            variant="primary"
            size="md"
            isLoading={isSaving}
            onClick={() => handleSaveProduct('published')}
            className="font-bold px-6"
          >
            حفظ ونشر المنتج
          </Button>
        </div>
      </div>

      {/* Success Notification Banner */}
      {savedProductId && (
        <div className="p-6 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-in fade-in">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-emerald-600 text-white flex items-center justify-center flex-shrink-0">
              <Check className="h-6 w-6 stroke-[3]" />
            </div>
            <div>
              <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-100">
                تم حفظ وترجمة ونشر المنتج بنجاح في كتالوج جيفورا
              </h3>
              <p className="text-xs text-emerald-800 dark:text-emerald-300">
                تم توليد المعرف الرقمي وترجمة النصوص تلقائياً للإنجليزية والبيانات جاهزة للعرض الفوري في المتجر.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link href={`/${locale}/admin/products`}>
              <Button size="sm" variant="outline">
                قائمة المنتجات
              </Button>
            </Link>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                setSavedProductId(null);
                setNameAr('');
                setShortDescAr('');
                setFullDescAr('');
                setBasePrice('');
                setDiscountedPrice('');
                setUploadedMedia([]);
                setBoxContents([]);
                setColors([]);
                setSizes([]);
                setShapes([]);
                setMaterials([]);
                setCustomOptions([]);
              }}
            >
              إضافة منتج آخر
            </Button>
          </div>
        </div>
      )}

      {/* 5-Tabs Navigation Bar */}
      <div className="flex border-b border-[var(--border-color)] overflow-x-auto gap-2 bg-[var(--card-bg)] p-2 rounded-md shadow-xs">
        {[
          { id: 'basic', label: '1. المعلومات الأساسية والنوع', icon: Package },
          { id: 'media', label: '2. الصور والوسائط', icon: ImageIcon },
          { id: 'pricing', label: '3. الأسعار والمخزون', icon: DollarSign },
          { id: 'customization', label: '4. التخصيص والخيارات', icon: SlidersHorizontal },
          { id: 'seo', label: '5. النشر والـ SEO والترجمة', icon: Eye },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-sm text-xs font-bold whitespace-nowrap transition-all ${
                isActive
                  ? 'bg-black text-white dark:bg-white dark:text-black shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-main)] hover:bg-[var(--bg-secondary)]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: BASIC INFO & TYPE & CATEGORY */}
      {activeTab === 'basic' && (
        <div className="space-y-6 animate-in fade-in">
          {/* Step 1: Type Selection - Exactly Two Types */}
          <div className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-md p-6 space-y-4 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-[var(--text-secondary)]">
                نوع المنتج
              </span>
              <span className="text-xs text-[var(--text-secondary)] font-medium">
                اختر نوع المنتج: بوكس أو منتج عادي
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[
                {
                  type: 'gift_box' as const,
                  icon: Gift,
                  title: 'بوكس',
                  desc: 'مجموعة مجمعة من الهدايا (ورد، شوكولاتة، إكسسوار) مع كارت إهداء وتغليف أنيق.',
                },
                {
                  type: 'standard' as const,
                  icon: Package,
                  title: 'منتج عادي',
                  desc: 'منتج فردي يتيح لك تحديد الألوان، الأشكال، الخامات، وإمكانية الطباعة أو الحفر بالليزر.',
                },
              ].map((item) => {
                const Icon = item.icon;
                const isSelected = selectedType === item.type;
                return (
                  <button
                    key={item.type}
                    type="button"
                    onClick={() => {
                      setSelectedType(item.type);
                      setMainCategory(item.type === 'gift_box' ? 'gift-boxes' : 'trending-gifts');
                    }}
                    className={`p-5 rounded-md border text-start cursor-pointer transition-all ${
                      isSelected
                        ? 'border-black dark:border-white bg-black/5 dark:bg-white/5 ring-2 ring-black dark:ring-white shadow-xs'
                        : 'border-[var(--border-color)] bg-[var(--card-bg)] hover:border-black/40 dark:hover:border-white/40'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div
                        className={`w-10 h-10 rounded-sm flex items-center justify-center ${
                          isSelected
                            ? 'bg-black text-white dark:bg-white dark:text-black'
                            : 'bg-neutral-100 dark:bg-neutral-800 text-[var(--text-main)]'
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      {isSelected && (
                        <span className="flex items-center gap-1 text-xs font-bold text-black dark:text-white">
                          <Check className="h-4 w-4" />
                          <span>تم الاختيار</span>
                        </span>
                      )}
                    </div>
                    <div className="mt-3">
                      <h3 className="text-base font-black text-[var(--text-main)]">{item.title}</h3>
                      <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">{item.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Basic Info */}
          <div className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-md p-6 space-y-5 shadow-xs">
            <div className="border-b border-[var(--border-color)] pb-3 flex items-center justify-between">
              <h2 className="text-base font-black text-[var(--text-main)]">
                المعلومات الأساسية للمنتج (بالعربية فقط)
              </h2>
              <span className="text-xs text-emerald-600 dark:text-emerald-400 font-bold bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-full border border-emerald-200 dark:border-emerald-800">
                الترجمة للإنجليزية تتم تلقائياً في الخلفية
              </span>
            </div>

            <div className="space-y-4">
              <Input
                label="اسم المنتج *"
                placeholder="مثال: بوكس الورد وسلسلة الفضة عيار 925"
                value={nameAr}
                onChange={(e) => setNameAr(e.target.value)}
                required
              />

              <Textarea
                label="الوصف التسويقي السريع (يظهر أسفل الاسم في صفحة المنتج والكروت)"
                placeholder="سطرين يوضحوا فكرة المنتج وتفاصيل تقديمه..."
                value={shortDescAr}
                onChange={(e) => setShortDescAr(e.target.value)}
                rows={2}
              />

              <Textarea
                label="الوصف التفصيلي (المحتويات، الخامات، المقاسات، والتغليف)"
                placeholder="اكتب كل تفاصيل ومميزات المنتج بالتفصيل: نوع المعدن، التغليف الأنيق، طريقة التوصيل..."
                value={fullDescAr}
                onChange={(e) => setFullDescAr(e.target.value)}
                rows={4}
              />
            </div>
          </div>

          {/* Categorization */}
          <div className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-md p-6 space-y-4 shadow-xs">
            <h3 className="text-sm font-black text-[var(--text-main)] border-b border-[var(--border-color)] pb-2">
              التصنيف والأقسام
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-[var(--text-main)]">
                  القسم الرئيسي في الموقع *
                </label>
                <select
                  value={mainCategory}
                  onChange={(e) => {
                    setMainCategory(e.target.value);
                    setSelectedCategoryId('');
                  }}
                  className="w-full h-11 rounded-sm border border-[var(--border-color)] bg-[var(--bg-main)] px-3 text-xs font-bold"
                >
                  {availableMainCats.map((mc) => (
                    <option key={mc.id} value={mc.slug || mc.id}>
                      {mc.name?.ar} ({mc.name?.en})
                    </option>
                  ))}
                </select>
              </div>

              {(() => {
                const effectiveMainSlug = selectedType === 'gift_box' ? 'gift-boxes' : mainCategory;
                const activeMain = availableMainCats.find(
                  (mc) => mc.slug === effectiveMainSlug || mc.id === effectiveMainSlug
                );
                const activeSubs = (activeMain?.subcategories || []).filter(
                  (s) => s.isVisible !== false
                );
                const extraSubs = categoriesList.filter(
                  (c) => c.mainCategory === effectiveMainSlug && !activeSubs.some((s) => s.id === c.id || s.slug === c.id)
                );
                const displaySubs = [
                  ...activeSubs.map((s) => ({ id: s.slug || s.id, nameAr: s.name?.ar || s.name?.en })),
                  ...extraSubs.map((c) => ({ id: c.id, nameAr: c.nameAr })),
                ];

                return (
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-bold text-[var(--text-main)] flex items-center justify-between">
                      <span>القسم الفرعي {selectedType === 'gift_box' ? '(في قسم بوكسات الهدايا)' : ''}</span>
                      {selectedType === 'gift_box' && (
                        <span className="text-[10px] text-emerald-600 font-bold">يقرأ أقسام البوكسات تلقائياً</span>
                      )}
                    </label>
                    <select
                      value={selectedCategoryId}
                      onChange={(e) => setSelectedCategoryId(e.target.value)}
                      className="w-full h-11 rounded-sm border border-[var(--border-color)] bg-[var(--bg-main)] px-3 text-xs font-bold"
                    >
                      <option value="">بدون قسم فرعي محدد</option>
                      {displaySubs.map((sub) => (
                        <option key={sub.id} value={sub.id}>
                          {sub.nameAr}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Tab 1 Navigation */}
          <div className="flex justify-end pt-4">
            <Button
              type="button"
              onClick={() => setActiveTab('media')}
              className="gap-2"
            >
              <span>التالي: الصور والوسائط</span>
              <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
            </Button>
          </div>
        </div>
      )}

      {/* TAB 2: MEDIA STUDIO */}
      {activeTab === 'media' && (
        <div className="space-y-6 animate-in fade-in">
          <div className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-md p-6 space-y-5 shadow-xs">
            <div className="border-b border-[var(--border-color)] pb-3 flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-[var(--text-main)]">
                  معرض الصور والوسائط (ImageKit)
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  ارفع صور المنتج بجودة عالية
                </p>
              </div>
              <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-[var(--bg-secondary)]">
                {uploadedMedia.length} وسائط
              </span>
            </div>

            {/* Upload Area */}
            <ImageKitUploader
              folder={`/products/${selectedType}`}
              onUploadSuccess={handleMediaUpload}
            />

            {/* Uploaded Gallery Grid */}
            {uploadedMedia.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3">
                {uploadedMedia.map((media, idx) => (
                  <div
                    key={media.fileId || idx}
                    className={`relative aspect-square rounded-md border overflow-hidden group ${
                      media.isCover
                        ? 'border-black dark:border-white ring-2 ring-black dark:ring-white'
                        : 'border-[var(--border-color)]'
                    }`}
                  >
                    <Image
                      src={media.url}
                      alt={media.name || 'Product Image'}
                      fill
                      className="object-cover"
                    />

                    {media.isCover && (
                      <span className="absolute top-2 start-2 bg-black text-white dark:bg-white dark:text-black text-[10px] font-black px-2 py-0.5 rounded-xs shadow-md">
                        صورة الغلاف
                      </span>
                    )}

                    <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2 p-2">
                      {!media.isCover && (
                        <button
                          type="button"
                          onClick={() => setCoverImage(idx)}
                          className="px-2 py-1 rounded-xs bg-white text-black text-xs font-bold hover:bg-neutral-100 transition-colors shadow-xs"
                        >
                          تعيين كغلاف
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => removeMedia(idx)}
                        className="p-1.5 rounded-xs bg-red-600 text-white hover:bg-red-700 transition-colors shadow-xs"
                        aria-label="Remove image"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setActiveTab('basic')}
            >
              السابق
            </Button>
            <Button
              type="button"
              onClick={() => setActiveTab('pricing')}
              className="gap-2"
            >
              <span>التالي: الأسعار والمخزون</span>
              <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
            </Button>
          </div>
        </div>
      )}

      {/* TAB 3: PRICING & INVENTORY */}
      {activeTab === 'pricing' && (
        <div className="space-y-6 animate-in fade-in">
          <div className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-md p-6 space-y-5 shadow-xs">
            <div className="border-b border-[var(--border-color)] pb-3">
              <h2 className="text-base font-black text-[var(--text-main)]">
                التسعير وحساب الأرباح والمخزون
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                حدد سعر البيع وسعر التكلفة لتتبع هوامش الربحية
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input
                label="سعر البيع الأصلي (جنيه) *"
                type="number"
                placeholder="250"
                value={basePrice}
                onChange={(e) => setBasePrice(e.target.value)}
                required
              />

              <Input
                label="سعر العرض / التخفيض (اختياري)"
                type="number"
                placeholder="199"
                value={discountedPrice}
                onChange={(e) => setDiscountedPrice(e.target.value)}
              />

              <Input
                label="سعر التكلفة الداخلي (لحساب الأرباح)"
                type="number"
                placeholder="120"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
              />
            </div>

            {numBase > 0 && numCost > 0 && (
              <div className="p-4 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <span className="font-bold text-[var(--text-main)]">
                    صافي الربح المتوقع لكل قطعة:
                  </span>
                  <span className="font-black text-emerald-600 dark:text-emerald-400 text-sm">
                    {formatPrice(profitAmount, 'EGP', locale)}
                  </span>
                </div>
                <div className="text-[var(--text-secondary)] font-semibold">
                  هامش الربحية: <strong className="text-[var(--text-main)]">{profitMargin}%</strong>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[var(--border-color)]">
              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-[var(--text-main)]">
                  كود الصنف (SKU)
                </label>
                <div className="flex gap-2">
                  <input
                    className="w-full h-11 rounded-sm border border-[var(--border-color)] bg-[var(--bg-main)] px-3 text-xs font-mono font-bold"
                    placeholder="GIV-STD-101"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={generateAutoSku}
                    className="px-3 h-11 rounded-sm border border-[var(--border-color)] text-xs font-bold hover:bg-[var(--bg-secondary)] flex-shrink-0"
                    title="توليد كود تلقائي"
                  >
                    توليد
                  </button>
                </div>
              </div>

              <Input
                label="الكمية المتاحة في المخزن"
                type="number"
                placeholder="20"
                value={inventory}
                onChange={(e) => setInventory(e.target.value)}
                required
              />

              <Input
                label="تنبيه انخفاض المخزون عند"
                type="number"
                placeholder="5"
                value={lowStockAlert}
                onChange={(e) => setLowStockAlert(e.target.value)}
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setActiveTab('media')}
            >
              السابق
            </Button>
            <Button
              type="button"
              onClick={() => setActiveTab('customization')}
              className="gap-2"
            >
              <span>التالي: التخصيص والخيارات</span>
              <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
            </Button>
          </div>
        </div>
      )}

      {/* TAB 4: CUSTOMIZATION & SPECIALIZED OPTIONS */}
      {activeTab === 'customization' && (
        <div className="space-y-6 animate-in fade-in">
          {/* ================= IF GIFT BOX ================= */}
          {selectedType === 'gift_box' && (
            <div className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-md p-6 space-y-6 shadow-xs">
              <div className="border-b border-[var(--border-color)] pb-3">
                <h2 className="text-base font-black text-[var(--text-main)]">
                  تجهيز البوكس، الأقسام الفرعية، ومحتويات الهدية
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  حدد القسم الفرعي في بوكسات الهدايا والمكونات المضمنة داخل البوكس
                </p>
              </div>

              {/* Gift Box Subcategory selector */}
              {(() => {
                const giftBoxMain = availableMainCats.find(
                  (mc) => mc.slug === 'gift-boxes' || mc.id === 'gift-boxes'
                );
                const subs = (giftBoxMain?.subcategories || []).filter((s) => s.isVisible !== false);
                const extraSubs = categoriesList.filter(
                  (c) => c.mainCategory === 'gift-boxes' && !subs.some((s) => s.id === c.id || s.slug === c.id)
                );
                const allGiftBoxSubs = [
                  ...subs.map((s) => ({ id: s.slug || s.id, nameAr: s.name?.ar || s.name?.en })),
                  ...extraSubs.map((c) => ({ id: c.id, nameAr: c.nameAr })),
                ];

                return (
                  <div className="p-4 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] space-y-2">
                    <label className="text-xs font-bold text-[var(--text-main)] flex items-center justify-between">
                      <span className="flex items-center gap-2">
                        <Gift className="h-4 w-4" />
                        <span>القسم الفرعي في بوكسات الهدايا *</span>
                      </span>
                      <span className="text-[11px] text-[var(--text-secondary)] font-normal">تم جلب الأقسام من لوحة التحكم</span>
                    </label>
                    <select
                      value={selectedCategoryId}
                      onChange={(e) => setSelectedCategoryId(e.target.value)}
                      className="w-full h-11 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] px-3 text-xs font-bold"
                    >
                      <option value="">بدون قسم فرعي محدد (يظهر في القسم الرئيسي للبوكسات)</option>
                      {allGiftBoxSubs.map((sub) => (
                        <option key={sub.id} value={sub.id}>
                          {sub.nameAr}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })()}

              {/* Target Audience */}
              <div className="space-y-3">
                <label className="text-xs font-bold text-[var(--text-main)] block">
                  الفئة المستهدفة للبوكس
                </label>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: 'women' as GiftBoxAudience, label: 'هدايا نسائية / للبنات' },
                    { id: 'men' as GiftBoxAudience, label: 'هدايا رجالية' },
                    { id: 'couples' as GiftBoxAudience, label: 'هدايا كابلز وخطوبة' },
                    { id: 'kids' as GiftBoxAudience, label: 'هدايا مواليد وأطفال' },
                    { id: 'corporate' as GiftBoxAudience, label: 'هدايا شركات وموظفين' },
                  ].map((aud) => (
                    <button
                      key={aud.id}
                      type="button"
                      onClick={() => setTargetAudience(aud.id)}
                      className={`px-3.5 py-2 rounded-sm text-xs font-bold border transition-colors ${
                        targetAudience === aud.id
                          ? 'bg-black text-white dark:bg-white dark:text-black border-black dark:border-white'
                          : 'border-[var(--border-color)] bg-[var(--bg-main)] text-[var(--text-secondary)] hover:text-[var(--text-main)]'
                      }`}
                    >
                      {aud.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Box Items List */}
              <div className="space-y-4 pt-4 border-t border-[var(--border-color)]">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-black text-[var(--text-main)]">
                      مكونات وعناصر البوكس المضمنة ({boxContents.length})
                    </h3>
                    <p className="text-[11px] text-[var(--text-secondary)]">تظهر هذه المكونات للعميل داخل صفحة تفاصيل البوكس</p>
                  </div>
                  {boxContents.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setBoxContents([])}
                      className="text-xs text-red-500 hover:underline"
                    >
                      مسح كافة المكونات
                    </button>
                  )}
                </div>

                {boxContents.length > 0 ? (
                  <div className="space-y-2">
                    {boxContents.map((item, idx) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between p-3 rounded-sm border border-[var(--border-color)] bg-[var(--bg-secondary)]"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {item.imageUrl ? (
                            <div className="relative w-11 h-11 rounded-xs overflow-hidden border border-[var(--border-color)] bg-white dark:bg-neutral-800 flex-shrink-0">
                              <Image src={item.imageUrl} alt="" fill className="object-cover" />
                            </div>
                          ) : (
                            <div className="w-11 h-11 rounded-xs bg-[var(--card-bg)] border border-[var(--border-color)] flex items-center justify-center text-neutral-400 flex-shrink-0">
                              <Gift className="h-5 w-5" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-black text-[var(--text-main)] truncate">
                                {typeof item.name === 'object' ? item.name.ar : item.name}
                              </span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded-xs font-bold border border-[var(--border-color)] bg-[var(--card-bg)] text-[var(--text-secondary)]">
                                {item.source === 'catalog' ? 'من منتجات الموقع' : 'منتج خارجي'}
                              </span>
                            </div>
                            {item.description?.ar && (
                              <p className="text-[11px] text-[var(--text-secondary)] truncate">{item.description.ar}</p>
                            )}
                            {item.price && item.price > 0 && (
                              <p className="text-[11px] font-bold text-neutral-500">{formatPrice(item.price, 'EGP', 'ar')}</p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-shrink-0">
                          {/* Qty controls */}
                          <div className="flex items-center border border-[var(--border-color)] rounded-xs bg-[var(--card-bg)] h-7">
                            <button
                              type="button"
                              onClick={() => {
                                const newQty = Math.max(1, (item.quantity || 1) - 1);
                                setBoxContents(boxContents.map((b) => (b.id === item.id ? { ...b, quantity: newQty } : b)));
                              }}
                              className="px-2 h-full text-xs font-bold hover:bg-neutral-100 dark:hover:bg-neutral-800"
                            >
                              -
                            </button>
                            <span className="px-2 text-xs font-bold text-[var(--text-main)]">{item.quantity}</span>
                            <button
                              type="button"
                              onClick={() => {
                                const newQty = (item.quantity || 1) + 1;
                                setBoxContents(boxContents.map((b) => (b.id === item.id ? { ...b, quantity: newQty } : b)));
                              }}
                              className="px-2 h-full text-xs font-bold hover:bg-neutral-100 dark:hover:bg-neutral-800"
                            >
                              +
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => setBoxContents(boxContents.filter((b) => b.id !== item.id))}
                            className="p-1.5 text-red-500 hover:text-red-700"
                            title="حذف المكون"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[var(--text-secondary)] italic p-3 border border-dashed border-[var(--border-color)] rounded-sm text-center">
                    لم تتم إضافة أي مكونات بعد إلى محتويات البوكس. يمكنك إضافة منتجات من الموقع أو إضافة منتجات ومكونات خارجية بالأسفل.
                  </p>
                )}

                {/* 1. Pick from Store Products (من منتجات الموقع نفسه) */}
                <div className="p-4 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-black text-[var(--text-main)] block flex items-center gap-1.5">
                        <Package className="h-4 w-4" />
                        <span>إضافة منتجات من الموقع نفسه داخل البوكس</span>
                      </span>
                      <p className="text-[11px] text-[var(--text-secondary)]">اختر من المنتجات الموجودة في الموقع لإدراجها تلقائياً بالبوكس</p>
                    </div>
                    <div className="w-full sm:w-64">
                      <Input
                        placeholder="بحث في منتجات الموقع..."
                        value={catalogSearch}
                        onChange={(e) => setCatalogSearch(e.target.value)}
                        leftElement={<Search className="h-3.5 w-3.5" />}
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>

                  {catalogOptions.length > 0 ? (
                    <div className="max-h-60 overflow-y-auto space-y-1.5 pe-1 border border-[var(--border-color)] rounded-sm p-2 bg-[var(--card-bg)]">
                      {catalogOptions
                        .filter((p) => !catalogSearch.trim() || p.nameAr.toLowerCase().includes(catalogSearch.trim().toLowerCase()))
                        .slice(0, 30)
                        .map((cProd) => {
                          const isAlreadyIn = boxContents.some((b) => b.productId === cProd.id);
                          return (
                            <div
                              key={cProd.id}
                              className="flex items-center justify-between p-2 rounded-xs border border-neutral-100 dark:border-neutral-800 hover:border-black/30 dark:hover:border-white/30 transition-all bg-[var(--bg-main)]"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                {cProd.image ? (
                                  <div className="relative w-8 h-8 rounded-xs overflow-hidden flex-shrink-0 border border-neutral-200 dark:border-neutral-700">
                                    <Image src={cProd.image} alt="" fill className="object-cover" />
                                  </div>
                                ) : (
                                  <div className="w-8 h-8 rounded-xs bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center flex-shrink-0 text-neutral-400">
                                    <Package className="h-4 w-4" />
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-[var(--text-main)] truncate">{cProd.nameAr}</p>
                                  <p className="text-[10px] text-neutral-500 font-mono">{formatPrice(cProd.price, 'EGP', 'ar')}</p>
                                </div>
                              </div>
                              <Button
                                type="button"
                                size="sm"
                                variant={isAlreadyIn ? 'secondary' : 'outline'}
                                onClick={() => addCatalogProductToBox(cProd)}
                                className="h-7 px-2.5 text-xs font-bold flex-shrink-0"
                              >
                                <Plus className="h-3 w-3 me-1" />
                                {isAlreadyIn ? 'إضافة قطعة أخرى' : 'إضافة للبوكس'}
                              </Button>
                            </div>
                          );
                        })}
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--text-secondary)] italic">لا توجد منتجات مسجلة في الموقع حالياً.</p>
                  )}
                </div>

                {/* 2. Add External Product Manually (منتجات خارج الموقع باسم وصورة يدوي) */}
                <div className="p-4 rounded-md border border-dashed border-[var(--border-color)] bg-[var(--bg-main)] space-y-4">
                  <div>
                    <span className="text-xs font-black text-[var(--text-main)] block flex items-center gap-1.5">
                      <Plus className="h-4 w-4" />
                      <span>إضافة منتجات من خارج الموقع يدوياً (اسم وصورة المنتج)</span>
                    </span>
                    <p className="text-[11px] text-[var(--text-secondary)]">أدخل اسم المنتج الخارجي، الكمية، وارفع صورته مباشرة للبوكس</p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <Input
                      placeholder="اسم المنتج الخارجي (مثال: برطمان كاندي، دبدوب)"
                      value={extItemName}
                      onChange={(e) => setExtItemName(e.target.value)}
                      className="sm:col-span-2"
                    />
                    <Input
                      type="number"
                      placeholder="الكمية"
                      value={extItemQty}
                      onChange={(e) => setExtItemQty(e.target.value)}
                    />
                  </div>

                  <Input
                    placeholder="وصف مختصر للمنتج الخارجي (اختياري - يظهر أسفل الاسم)"
                    value={extItemDesc}
                    onChange={(e) => setExtItemDesc(e.target.value)}
                  />

                  {/* External Item Image Picker / Upload */}
                  <div className="p-3 bg-[var(--card-bg)] rounded-sm border border-[var(--border-color)] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5">
                        <ImageIcon className="h-3.5 w-3.5" />
                        <span>صورة المنتج الخارجي (اختياري):</span>
                      </span>
                      {extItemImage && (
                        <button
                          type="button"
                          onClick={() => setExtItemImage('')}
                          className="text-[11px] text-red-500 hover:underline cursor-pointer"
                        >
                          إزالة الصورة
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-3">
                      {extItemImage ? (
                        <div className="relative w-12 h-12 rounded-sm overflow-hidden border border-[var(--border-color)] flex-shrink-0">
                          <Image src={extItemImage} alt="" fill className="object-cover" />
                        </div>
                      ) : (
                        <div className="w-12 h-12 rounded-sm border border-dashed border-[var(--border-color)] flex items-center justify-center flex-shrink-0 text-neutral-400">
                          <ImageIcon className="h-5 w-5" />
                        </div>
                      )}

                      <div className="flex-1 flex flex-wrap items-center gap-2">
                        <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xs border border-[var(--border-color)] bg-white dark:bg-neutral-800 text-xs font-bold hover:border-black dark:hover:border-white transition-colors">
                          <Upload className="h-3.5 w-3.5" />
                          <span>{isUploadingExtImg ? 'جاري الرفع...' : 'رفع صورة من الجهاز'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            disabled={isUploadingExtImg}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleDirectVariationUpload(file, setExtItemImage, setIsUploadingExtImg);
                            }}
                          />
                        </label>

                        {uploadedMedia.length > 0 && (
                          <div className="flex items-center gap-1.5 overflow-x-auto max-w-[280px] py-1">
                            {uploadedMedia.map((m, mIdx) => (
                              <button
                                key={mIdx}
                                type="button"
                                onClick={() => setExtItemImage(m.url)}
                                className={cn(
                                  'relative w-8 h-8 rounded-xs overflow-hidden border transition-all flex-shrink-0 cursor-pointer',
                                  extItemImage === m.url
                                    ? 'border-black dark:border-white ring-1 ring-black dark:ring-white'
                                    : 'border-neutral-200 dark:border-neutral-700 opacity-60 hover:opacity-100'
                                )}
                              >
                                <Image src={m.url} alt="" fill className="object-cover" />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <Button type="button" onClick={addExternalItemToBox} size="md">
                    + إضافة المنتج الخارجي للبوكس
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* ================= IF STANDARD PRODUCT ================= */}
          {selectedType === 'standard' && (
            <div className="space-y-6">
              {/* BLOCK 1: VARIANTS (Colors, Sizes, Shapes, Materials) */}
              <div className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-md p-6 space-y-6 shadow-xs">
                <div className="border-b border-[var(--border-color)] pb-3">
                  <h2 className="text-base font-black text-[var(--text-main)]">
                    خيارات ومتغيرات المنتج (ألوان، أحجام ومقاسات، أشكال، خامات)
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    حدد ما إذا كان للمنتج خيارات يختار منها العميل قبل الإضافة للسلة مع صورة وسعر خاص لكل اختيار
                  </p>
                </div>

                {/* Option 1: Colors (Name, Image, Price - No Hex Code) */}
                <div className="p-4 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] space-y-4">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hasColors}
                      onChange={(e) => setHasColors(e.target.checked)}
                      className="h-4 w-4 accent-black"
                    />
                    <div className="flex items-center gap-2">
                      <Palette className="h-4 w-4 text-[var(--text-main)]" />
                      <div>
                        <p className="text-xs font-bold text-[var(--text-main)]">هل للمنتج ألوان متعددة؟</p>
                        <p className="text-[11px] text-[var(--text-secondary)]">تفعيل خيارات الألوان (اسم اللون وصورته مع إمكانية تحديد سعر خاص لكل لون)</p>
                      </div>
                    </div>
                  </label>

                  {hasColors && (
                    <div className="pt-3 border-t border-[var(--border-color)] space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <Input
                          placeholder="اسم اللون (مثال: أبيض لؤلؤي، أسود ملكي، ذهبي، كحلي)"
                          value={newColorName}
                          onChange={(e) => setNewColorName(e.target.value)}
                        />
                        <Input
                          type="number"
                          placeholder="السعر الخاص باللون (اختياري - افتراضياً سعر المنتج الأساسي)"
                          value={newColorPrice}
                          onChange={(e) => setNewColorPrice(e.target.value)}
                        />
                      </div>

                      {/* Image selector for Color */}
                      <div className="p-3 bg-[var(--card-bg)] rounded-sm border border-[var(--border-color)] space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5">
                            <ImageIcon className="h-3.5 w-3.5" />
                            <span>صورة هذا اللون (تتحدث الصورة الرئيسية تلقائياً عند اختيار العميل للون):</span>
                          </span>
                          {newColorImage && (
                            <button
                              type="button"
                              onClick={() => setNewColorImage('')}
                              className="text-[11px] text-red-500 hover:underline cursor-pointer"
                            >
                              إزالة الصورة
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-3">
                          {newColorImage ? (
                            <div className="relative w-12 h-12 rounded-sm overflow-hidden border border-[var(--border-color)] flex-shrink-0">
                              <Image src={newColorImage} alt="" fill className="object-cover" />
                            </div>
                          ) : (
                            <div className="w-12 h-12 rounded-sm border border-dashed border-[var(--border-color)] flex items-center justify-center flex-shrink-0 text-neutral-400">
                              <Palette className="h-5 w-5" />
                            </div>
                          )}

                          <div className="flex-1 flex flex-wrap items-center gap-2">
                            <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xs border border-[var(--border-color)] bg-white dark:bg-neutral-800 text-xs font-bold hover:border-black dark:hover:border-white transition-colors">
                              <Upload className="h-3.5 w-3.5" />
                              <span>{isUploadingColorImg ? 'جاري الرفع...' : 'رفع صورة من الجهاز'}</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                disabled={isUploadingColorImg}
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) handleDirectVariationUpload(file, setNewColorImage, setIsUploadingColorImg);
                                }}
                              />
                            </label>

                            {uploadedMedia.length > 0 && (
                              <div className="flex items-center gap-1.5 overflow-x-auto max-w-[280px] py-1">
                                {uploadedMedia.map((m, mIdx) => (
                                  <button
                                    key={mIdx}
                                    type="button"
                                    onClick={() => setNewColorImage(m.url)}
                                    className={cn(
                                      'relative w-8 h-8 rounded-xs overflow-hidden border transition-all flex-shrink-0 cursor-pointer',
                                      newColorImage === m.url
                                        ? 'border-black dark:border-white ring-1 ring-black dark:ring-white'
                                        : 'border-neutral-200 dark:border-neutral-700 opacity-60 hover:opacity-100'
                                    )}
                                  >
                                    <Image src={m.url} alt="" fill className="object-cover" />
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      <Button type="button" onClick={addColorItem} size="md">
                        + إضافة اللون
                      </Button>

                      {colors.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 pt-2">
                          {colors.map((c, idx) => (
                            <div
                              key={idx}
                              className="flex items-center justify-between p-2.5 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] text-xs font-bold shadow-2xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {c.imageUrl ? (
                                  <div className="relative w-9 h-9 rounded-xs overflow-hidden border border-[var(--border-color)] flex-shrink-0">
                                    <Image src={c.imageUrl} alt="" fill className="object-cover" />
                                  </div>
                                ) : (
                                  <div className="w-9 h-9 rounded-xs bg-[var(--bg-main)] flex items-center justify-center flex-shrink-0 text-neutral-400">
                                    <Palette className="h-4 w-4" />
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <p className="truncate font-black">{c.name}</p>
                                  <p className="text-[11px] text-neutral-500 font-normal">
                                    {c.price ? formatPrice(c.price, 'EGP', 'ar') : 'سعر المنتج الأساسي'}
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => setColors(colors.filter((_, i) => i !== idx))}
                                className="p-1 text-red-500 hover:text-red-700 flex-shrink-0"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Option 2: Sizes / Dimensions */}
                <div className="p-4 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] space-y-4">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hasSizes}
                      onChange={(e) => setHasSizes(e.target.checked)}
                      className="h-4 w-4 accent-black"
                    />
                    <div className="flex items-center gap-2">
                      <Ruler className="h-4 w-4 text-[var(--text-main)]" />
                      <div>
                        <p className="text-xs font-bold text-[var(--text-main)]">هل للمنتج أحجام أو مقاسات متعددة؟</p>
                        <p className="text-[11px] text-[var(--text-secondary)]">تفعيل خيارات الحجم والمقاس (صغير، متوسط، كبير، أو أبعاد بالسنتيمتر) مع تحديد سعر خاص لكل مقاس</p>
                      </div>
                    </div>
                  </label>

                  {hasSizes && (
                    <div className="pt-3 border-t border-[var(--border-color)] space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <Input
                          placeholder="اسم الحجم أو المقاس (مثال: صغير 20 سم، وسط، كبير، 20x30 سم، S، M، L)"
                          value={newSizeName}
                          onChange={(e) => setNewSizeName(e.target.value)}
                        />
                        <Input
                          type="number"
                          placeholder="السعر الخاص بالمقاس (اختياري - افتراضياً سعر المنتج الأساسي)"
                          value={newSizePrice}
                          onChange={(e) => setNewSizePrice(e.target.value)}
                        />
                      </div>

                      {/* Image selector for Size (optional) */}
                      <div className="p-3 bg-[var(--card-bg)] rounded-sm border border-[var(--border-color)] space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5">
                            <ImageIcon className="h-3.5 w-3.5" />
                            <span>صورة توضيحية لهذا المقاس (اختياري):</span>
                          </span>
                          {newSizeImage && (
                            <button
                              type="button"
                              onClick={() => setNewSizeImage('')}
                              className="text-[11px] text-red-500 hover:underline cursor-pointer"
                            >
                              إزالة الصورة
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-3">
                          {newSizeImage ? (
                            <div className="relative w-12 h-12 rounded-sm overflow-hidden border border-[var(--border-color)] flex-shrink-0">
                              <Image src={newSizeImage} alt="" fill className="object-cover" />
                            </div>
                          ) : (
                            <div className="w-12 h-12 rounded-sm border border-dashed border-[var(--border-color)] flex items-center justify-center flex-shrink-0 text-neutral-400">
                              <Ruler className="h-5 w-5" />
                            </div>
                          )}

                          <div className="flex-1 flex flex-wrap items-center gap-2">
                            <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xs border border-[var(--border-color)] bg-white dark:bg-neutral-800 text-xs font-bold hover:border-black dark:hover:border-white transition-colors">
                              <Upload className="h-3.5 w-3.5" />
                              <span>{isUploadingSizeImg ? 'جاري الرفع...' : 'رفع صورة من الجهاز'}</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                disabled={isUploadingSizeImg}
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) handleDirectVariationUpload(file, setNewSizeImage, setIsUploadingSizeImg);
                                }}
                              />
                            </label>

                            {uploadedMedia.length > 0 && (
                              <div className="flex items-center gap-1.5 overflow-x-auto max-w-[280px] py-1">
                                {uploadedMedia.map((m, mIdx) => (
                                  <button
                                    key={mIdx}
                                    type="button"
                                    onClick={() => setNewSizeImage(m.url)}
                                    className={cn(
                                      'relative w-8 h-8 rounded-xs overflow-hidden border transition-all flex-shrink-0 cursor-pointer',
                                      newSizeImage === m.url
                                        ? 'border-black dark:border-white ring-1 ring-black dark:ring-white'
                                        : 'border-neutral-200 dark:border-neutral-700 opacity-60 hover:opacity-100'
                                    )}
                                  >
                                    <Image src={m.url} alt="" fill className="object-cover" />
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      <Button type="button" onClick={addSizeItem} size="md">
                        + إضافة الحجم / المقاس
                      </Button>

                      {sizes.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 pt-2">
                          {sizes.map((s, idx) => (
                            <div
                              key={idx}
                              className="flex items-center justify-between p-2.5 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] text-xs font-bold shadow-2xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {s.imageUrl ? (
                                  <div className="relative w-9 h-9 rounded-xs overflow-hidden border border-[var(--border-color)] flex-shrink-0">
                                    <Image src={s.imageUrl} alt="" fill className="object-cover" />
                                  </div>
                                ) : (
                                  <div className="w-9 h-9 rounded-xs bg-[var(--bg-main)] flex items-center justify-center flex-shrink-0 text-neutral-400">
                                    <Ruler className="h-4 w-4" />
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <p className="truncate font-black">{s.name}</p>
                                  <p className="text-[11px] text-neutral-500 font-normal">
                                    {s.price ? formatPrice(s.price, 'EGP', 'ar') : 'سعر المنتج الأساسي'}
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => setSizes(sizes.filter((_, i) => i !== idx))}
                                className="p-1 text-red-500 hover:text-red-700 flex-shrink-0"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Option 2: Shapes */}
                <div className="p-4 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] space-y-4">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hasShapes}
                      onChange={(e) => setHasShapes(e.target.checked)}
                      className="h-4 w-4 accent-black"
                    />
                    <div className="flex items-center gap-2">
                      <Shapes className="h-4 w-4 text-[var(--text-main)]" />
                      <div>
                        <p className="text-xs font-bold text-[var(--text-main)]">هل للمنتج أشكال أو موديلات متعددة؟</p>
                        <p className="text-[11px] text-[var(--text-secondary)]">تفعيل خيارات الشكل (مثل: قلب، دائري، مستطيل، إنفينيتي) مع صورة وسعر خاص لكل شكل</p>
                      </div>
                    </div>
                  </label>

                  {hasShapes && (
                    <div className="pt-3 border-t border-[var(--border-color)] space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <Input
                          placeholder="اسم الشكل أو الموديل (مثال: قلب مفرغ، دائري كلاسيكي)"
                          value={newShapeName}
                          onChange={(e) => setNewShapeName(e.target.value)}
                        />
                        <Input
                          type="number"
                          placeholder="السعر الخاص (اختياري - افتراضياً سعر المنتج الأساسي)"
                          value={newShapePrice}
                          onChange={(e) => setNewShapePrice(e.target.value)}
                        />
                      </div>

                      {/* Image selector for Shape */}
                      <div className="p-3 bg-[var(--card-bg)] rounded-sm border border-[var(--border-color)] space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5">
                            <ImageIcon className="h-3.5 w-3.5" />
                            <span>صورة هذا الشكل (اختياري):</span>
                          </span>
                          {newShapeImage && (
                            <button
                              type="button"
                              onClick={() => setNewShapeImage('')}
                              className="text-[11px] text-red-500 hover:underline cursor-pointer"
                            >
                              إزالة الصورة
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-3">
                          {newShapeImage ? (
                            <div className="relative w-12 h-12 rounded-sm overflow-hidden border border-[var(--border-color)] flex-shrink-0">
                              <Image src={newShapeImage} alt="" fill className="object-cover" />
                            </div>
                          ) : (
                            <div className="w-12 h-12 rounded-sm border border-dashed border-[var(--border-color)] flex items-center justify-center flex-shrink-0 text-neutral-400">
                              <Shapes className="h-5 w-5" />
                            </div>
                          )}

                          <div className="flex-1 flex flex-wrap items-center gap-2">
                            {/* Direct file upload */}
                            <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xs border border-[var(--border-color)] bg-white dark:bg-neutral-800 text-xs font-bold hover:border-black dark:hover:border-white transition-colors">
                              <Upload className="h-3.5 w-3.5" />
                              <span>{isUploadingShapeImg ? 'جاري الرفع...' : 'رفع صورة من الجهاز'}</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                disabled={isUploadingShapeImg}
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) handleDirectVariationUpload(file, setNewShapeImage, setIsUploadingShapeImg);
                                }}
                              />
                            </label>

                            {/* Pick from gallery */}
                            {uploadedMedia.length > 0 && (
                              <div className="flex items-center gap-1.5 overflow-x-auto max-w-[280px] py-1">
                                {uploadedMedia.map((m, mIdx) => (
                                  <button
                                    key={mIdx}
                                    type="button"
                                    onClick={() => setNewShapeImage(m.url)}
                                    className={cn(
                                      'relative w-8 h-8 rounded-xs overflow-hidden border transition-all flex-shrink-0 cursor-pointer',
                                      newShapeImage === m.url
                                        ? 'border-black dark:border-white ring-1 ring-black dark:ring-white'
                                        : 'border-neutral-200 dark:border-neutral-700 opacity-60 hover:opacity-100'
                                    )}
                                  >
                                    <Image src={m.url} alt="" fill className="object-cover" />
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      <Button type="button" onClick={addShapeItem} size="md">
                        + إضافة هذا الشكل
                      </Button>

                      {shapes.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 pt-2">
                          {shapes.map((s, idx) => (
                            <div
                              key={idx}
                              className="flex items-center gap-2.5 p-2 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] text-xs"
                            >
                              {s.imageUrl ? (
                                <div className="relative w-9 h-9 rounded-xs overflow-hidden border border-[var(--border-color)] flex-shrink-0">
                                  <Image src={s.imageUrl} alt="" fill className="object-cover" />
                                </div>
                              ) : (
                                <div className="w-9 h-9 rounded-xs bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center flex-shrink-0 text-neutral-400">
                                  <Shapes className="h-4 w-4" />
                                </div>
                              )}
                              <div className="flex-1 min-w-0">
                                <p className="font-bold text-[var(--text-main)] truncate">{s.name}</p>
                                <p className="text-[11px] text-[var(--text-secondary)]">
                                  {s.price && s.price > 0 ? `${formatPrice(s.price, 'EGP', 'ar')}` : 'السعر الأساسي'}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => setShapes(shapes.filter((_, i) => i !== idx))}
                                className="text-red-500 hover:text-red-700 p-1 cursor-pointer"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Option 3: Materials */}
                <div className="p-4 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] space-y-4">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hasMaterials}
                      onChange={(e) => setHasMaterials(e.target.checked)}
                      className="h-4 w-4 accent-black"
                    />
                    <div className="flex items-center gap-2">
                      <Gem className="h-4 w-4 text-[var(--text-main)]" />
                      <div>
                        <p className="text-xs font-bold text-[var(--text-main)]">هل للمنتج خامات وخيارات تصنيع متعددة؟</p>
                        <p className="text-[11px] text-[var(--text-secondary)]">تفعيل خيارات الخامة (مثل: فضة عيار 925، ستانلس، خشب طبيعي) مع صورة وسعر خاص</p>
                      </div>
                    </div>
                  </label>

                  {hasMaterials && (
                    <div className="pt-3 border-t border-[var(--border-color)] space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <Input
                          placeholder="اسم الخامة (مثال: فضة إيطالي 925، خشب زان)"
                          value={newMaterialName}
                          onChange={(e) => setNewMaterialName(e.target.value)}
                        />
                        <Input
                          type="number"
                          placeholder="السعر الخاص (اختياري - افتراضياً سعر المنتج الأساسي)"
                          value={newMaterialPrice}
                          onChange={(e) => setNewMaterialPrice(e.target.value)}
                        />
                      </div>

                      {/* Image selector for Material */}
                      <div className="p-3 bg-[var(--card-bg)] rounded-sm border border-[var(--border-color)] space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5">
                            <ImageIcon className="h-3.5 w-3.5" />
                            <span>صورة هذه الخامة (اختياري):</span>
                          </span>
                          {newMaterialImage && (
                            <button
                              type="button"
                              onClick={() => setNewMaterialImage('')}
                              className="text-[11px] text-red-500 hover:underline cursor-pointer"
                            >
                              إزالة الصورة
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-3">
                          {newMaterialImage ? (
                            <div className="relative w-12 h-12 rounded-sm overflow-hidden border border-[var(--border-color)] flex-shrink-0">
                              <Image src={newMaterialImage} alt="" fill className="object-cover" />
                            </div>
                          ) : (
                            <div className="w-12 h-12 rounded-sm border border-dashed border-[var(--border-color)] flex items-center justify-center flex-shrink-0 text-neutral-400">
                              <Gem className="h-5 w-5" />
                            </div>
                          )}

                          <div className="flex-1 flex flex-wrap items-center gap-2">
                            {/* Direct file upload */}
                            <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xs border border-[var(--border-color)] bg-white dark:bg-neutral-800 text-xs font-bold hover:border-black dark:hover:border-white transition-colors">
                              <Upload className="h-3.5 w-3.5" />
                              <span>{isUploadingMaterialImg ? 'جاري الرفع...' : 'رفع صورة من الجهاز'}</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                disabled={isUploadingMaterialImg}
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) handleDirectVariationUpload(file, setNewMaterialImage, setIsUploadingMaterialImg);
                                }}
                              />
                            </label>

                            {/* Pick from gallery */}
                            {uploadedMedia.length > 0 && (
                              <div className="flex items-center gap-1.5 overflow-x-auto max-w-[280px] py-1">
                                {uploadedMedia.map((m, mIdx) => (
                                  <button
                                    key={mIdx}
                                    type="button"
                                    onClick={() => setNewMaterialImage(m.url)}
                                    className={cn(
                                      'relative w-8 h-8 rounded-xs overflow-hidden border transition-all flex-shrink-0 cursor-pointer',
                                      newMaterialImage === m.url
                                        ? 'border-black dark:border-white ring-1 ring-black dark:ring-white'
                                        : 'border-neutral-200 dark:border-neutral-700 opacity-60 hover:opacity-100'
                                    )}
                                  >
                                    <Image src={m.url} alt="" fill className="object-cover" />
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      <Button type="button" onClick={addMaterialItem} size="md">
                        + إضافة هذه الخامة
                      </Button>

                      {materials.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 pt-2">
                          {materials.map((m, idx) => (
                            <div
                              key={idx}
                              className="flex items-center gap-2.5 p-2 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] text-xs"
                            >
                              {m.imageUrl ? (
                                <div className="relative w-9 h-9 rounded-xs overflow-hidden border border-[var(--border-color)] flex-shrink-0">
                                  <Image src={m.imageUrl} alt="" fill className="object-cover" />
                                </div>
                              ) : (
                                <div className="w-9 h-9 rounded-xs bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center flex-shrink-0 text-neutral-400">
                                  <Gem className="h-4 w-4" />
                                </div>
                              )}
                              <div className="flex-1 min-w-0">
                                <p className="font-bold text-[var(--text-main)] truncate">{m.name}</p>
                                <p className="text-[11px] text-[var(--text-secondary)]">
                                  {m.price && m.price > 0 ? `${formatPrice(m.price, 'EGP', 'ar')}` : 'السعر الأساسي'}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => setMaterials(materials.filter((_, i) => i !== idx))}
                                className="text-red-500 hover:text-red-700 p-1 cursor-pointer"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Option 4: General Additions / Custom Options */}
                <div className="p-4 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] space-y-4">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hasCustomOptions}
                      onChange={(e) => setHasCustomOptions(e.target.checked)}
                      className="h-4 w-4 accent-black"
                    />
                    <div className="flex items-center gap-2">
                      <Package className="h-4 w-4 text-[var(--text-main)]" />
                      <div>
                        <p className="text-xs font-bold text-[var(--text-main)]">هل للمنتج إضافات أو ملحقات أو خصائص إضافية؟</p>
                        <p className="text-[11px] text-[var(--text-secondary)]">تفعيل خيارات إضافية (مثل: قاعدة خشبية مضيئة، سلسلة إضافية، تغليف خاص) مع صورة وسعر خاص</p>
                      </div>
                    </div>
                  </label>

                  {hasCustomOptions && (
                    <div className="pt-3 border-t border-[var(--border-color)] space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <Input
                          placeholder="اسم الإضافة أو الخاصية (مثال: قاعدة خشبية مضيئة LED)"
                          value={newOptionName}
                          onChange={(e) => setNewOptionName(e.target.value)}
                        />
                        <Input
                          type="number"
                          placeholder="السعر الخاص (اختياري - افتراضياً سعر المنتج الأساسي)"
                          value={newOptionPrice}
                          onChange={(e) => setNewOptionPrice(e.target.value)}
                        />
                      </div>

                      {/* Image selector for Option */}
                      <div className="p-3 bg-[var(--card-bg)] rounded-sm border border-[var(--border-color)] space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5">
                            <ImageIcon className="h-3.5 w-3.5" />
                            <span>صورة هذه الإضافة (اختياري):</span>
                          </span>
                          {newOptionImage && (
                            <button
                              type="button"
                              onClick={() => setNewOptionImage('')}
                              className="text-[11px] text-red-500 hover:underline cursor-pointer"
                            >
                              إزالة الصورة
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-3">
                          {newOptionImage ? (
                            <div className="relative w-12 h-12 rounded-sm overflow-hidden border border-[var(--border-color)] flex-shrink-0">
                              <Image src={newOptionImage} alt="" fill className="object-cover" />
                            </div>
                          ) : (
                            <div className="w-12 h-12 rounded-sm border border-dashed border-[var(--border-color)] flex items-center justify-center flex-shrink-0 text-neutral-400">
                              <Package className="h-5 w-5" />
                            </div>
                          )}

                          <div className="flex-1 flex flex-wrap items-center gap-2">
                            {/* Direct file upload */}
                            <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xs border border-[var(--border-color)] bg-white dark:bg-neutral-800 text-xs font-bold hover:border-black dark:hover:border-white transition-colors">
                              <Upload className="h-3.5 w-3.5" />
                              <span>{isUploadingOptionImg ? 'جاري الرفع...' : 'رفع صورة من الجهاز'}</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                disabled={isUploadingOptionImg}
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) handleDirectVariationUpload(file, setNewOptionImage, setIsUploadingOptionImg);
                                }}
                              />
                            </label>

                            {/* Pick from gallery */}
                            {uploadedMedia.length > 0 && (
                              <div className="flex items-center gap-1.5 overflow-x-auto max-w-[280px] py-1">
                                {uploadedMedia.map((m, mIdx) => (
                                  <button
                                    key={mIdx}
                                    type="button"
                                    onClick={() => setNewOptionImage(m.url)}
                                    className={cn(
                                      'relative w-8 h-8 rounded-xs overflow-hidden border transition-all flex-shrink-0 cursor-pointer',
                                      newOptionImage === m.url
                                        ? 'border-black dark:border-white ring-1 ring-black dark:ring-white'
                                        : 'border-neutral-200 dark:border-neutral-700 opacity-60 hover:opacity-100'
                                    )}
                                  >
                                    <Image src={m.url} alt="" fill className="object-cover" />
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      <Button type="button" onClick={addCustomOptionItem} size="md">
                        + إضافة هذه الخاصية
                      </Button>

                      {customOptions.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 pt-2">
                          {customOptions.map((opt, idx) => (
                            <div
                              key={idx}
                              className="flex items-center gap-2.5 p-2 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] text-xs"
                            >
                              {opt.imageUrl ? (
                                <div className="relative w-9 h-9 rounded-xs overflow-hidden border border-[var(--border-color)] flex-shrink-0">
                                  <Image src={opt.imageUrl} alt="" fill className="object-cover" />
                                </div>
                              ) : (
                                <div className="w-9 h-9 rounded-xs bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center flex-shrink-0 text-neutral-400">
                                  <Package className="h-4 w-4" />
                                </div>
                              )}
                              <div className="flex-1 min-w-0">
                                <p className="font-bold text-[var(--text-main)] truncate">{opt.name}</p>
                                <p className="text-[11px] text-[var(--text-secondary)]">
                                  {opt.price && opt.price > 0 ? `${formatPrice(opt.price, 'EGP', 'ar')}` : 'السعر الأساسي'}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => setCustomOptions(customOptions.filter((_, i) => i !== idx))}
                                className="text-red-500 hover:text-red-700 p-1 cursor-pointer"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* BLOCK 2: CUSTOMIZATION CAPABILITIES (Printing & Engraving) */}
              <div className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-md p-6 space-y-6 shadow-xs">
                <div className="border-b border-[var(--border-color)] pb-3">
                  <h2 className="text-base font-black text-[var(--text-main)]">
                    إمكانية الطباعة والحفر بالليزر
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    العميل سيرسل الصور ونصوص الحفر في صفحة إتمام الطلب أثناء كتابة بياناته وليس في صفحة تفاصيل المنتج
                  </p>
                </div>

                {/* Capability 1: Printable */}
                <div className="p-4 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] space-y-4">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isPrintable}
                      onChange={(e) => setIsPrintable(e.target.checked)}
                      className="h-4 w-4 accent-black"
                    />
                    <div className="flex items-center gap-2">
                      <Printer className="h-4 w-4 text-[var(--text-main)]" />
                      <div>
                        <p className="text-xs font-bold text-[var(--text-main)]">هل المنتج قابل للطباعة؟</p>
                        <p className="text-[11px] text-[var(--text-secondary)]">يتيح للعميل رفع صور لطباعتها على المنتج</p>
                      </div>
                    </div>
                  </label>

                  {isPrintable && (
                    <div className="pt-3 border-t border-[var(--border-color)] space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <Input
                          label="الحد الأقصى لعدد الصور المسموح برفعها *"
                          type="number"
                          min={1}
                          max={10}
                          placeholder="1"
                          value={maxPhotos}
                          onChange={(e) => setMaxPhotos(e.target.value)}
                          required
                        />
                      </div>
                      <div className="p-3 rounded-sm bg-neutral-100 dark:bg-neutral-800 text-xs text-[var(--text-secondary)]">
                        ملاحظة: سيتم طلب رفع الصور ({maxPhotos || 1} صور) من العميل أثناء خطوة إتمام الطلب عند إدخال بيانات الشحن، ولن تظهر خانات رفع الصور في صفحة تفاصيل المنتج.
                      </div>
                    </div>
                  )}
                </div>

                {/* Capability 2: Engravable */}
                <div className="p-4 rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] space-y-4">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isEngravable}
                      onChange={(e) => setIsEngravable(e.target.checked)}
                      className="h-4 w-4 accent-black"
                    />
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-[var(--text-main)]" />
                      <div>
                        <p className="text-xs font-bold text-[var(--text-main)]">هل المنتج قابل للحفر بالليزر؟</p>
                        <p className="text-[11px] text-[var(--text-secondary)]">يتيح للعميل إرسال اسم أو تاريخ أو عبارة لحفرها على المنتج</p>
                      </div>
                    </div>
                  </label>

                  {isEngravable && (
                    <div className="pt-3 border-t border-[var(--border-color)] space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <Input
                          label="الحد الأقصى لعدد حروف النص المطلوب حفره"
                          type="number"
                          placeholder="40"
                          value={engravingCharLimit}
                          onChange={(e) => setEngravingCharLimit(e.target.value)}
                        />
                        <label className="flex items-center gap-2 pt-6 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={allowEngravingDate}
                            onChange={(e) => setAllowEngravingDate(e.target.checked)}
                            className="h-4 w-4 accent-black"
                          />
                          <span className="text-xs font-bold text-[var(--text-main)]">
                            السماح بإضافة تاريخ ذكرى خاص
                          </span>
                        </label>
                      </div>
                      <div className="p-3 rounded-sm bg-neutral-100 dark:bg-neutral-800 text-xs text-[var(--text-secondary)]">
                        ملاحظة: سيطلب من العميل إدخال نص الحفر أثناء خطوة إتمام الطلب عند إدخال بيانات الشحن، ولن تظهر في صفحة تفاصيل المنتج.
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setActiveTab('pricing')}
            >
              السابق
            </Button>
            <Button
              type="button"
              onClick={() => setActiveTab('seo')}
              className="gap-2"
            >
              <span>التالي: النشر والـ SEO والترجمة</span>
              <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
            </Button>
          </div>
        </div>
      )}

      {/* TAB 5: PUBLISHING, SEO & PREVIEW */}
      {activeTab === 'seo' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start animate-in fade-in">
          <div className="lg:col-span-7 space-y-6">
            {/* Status & Visibility */}
            <div className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-md p-6 space-y-4 shadow-xs">
              <h3 className="text-sm font-black text-[var(--text-main)] border-b border-[var(--border-color)] pb-2">
                حالة وتوقيت النشر
              </h3>

              <div className="space-y-3">
                <label className="flex items-center gap-3 p-3 rounded-sm border border-[var(--border-color)] cursor-pointer has-[:checked]:bg-[var(--bg-secondary)]">
                  <input
                    type="radio"
                    name="product_status"
                    value="published"
                    checked={status === 'published'}
                    onChange={() => setStatus('published')}
                    className="h-4 w-4 accent-black"
                  />
                  <div>
                    <p className="text-xs font-bold text-[var(--text-main)]">منشور في المتجر الآن</p>
                    <p className="text-[11px] text-[var(--text-secondary)]">يظهر فوراً للعملاء ومتاح لإتمام الطلب</p>
                  </div>
                </label>

                <label className="flex items-center gap-3 p-3 rounded-sm border border-[var(--border-color)] cursor-pointer has-[:checked]:bg-[var(--bg-secondary)]">
                  <input
                    type="radio"
                    name="product_status"
                    value="draft"
                    checked={status === 'draft'}
                    onChange={() => setStatus('draft')}
                    className="h-4 w-4 accent-black"
                  />
                  <div>
                    <p className="text-xs font-bold text-[var(--text-main)]">حفظ كمسودة للتجهيز</p>
                    <p className="text-[11px] text-[var(--text-secondary)]">لا يظهر في واجهة المتجر حتى تقوم بنشره</p>
                  </div>
                </label>
              </div>
            </div>

            {/* Merchandising Badges */}
            <div className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-md p-6 space-y-4 shadow-xs">
              <h3 className="text-sm font-black text-[var(--text-main)] border-b border-[var(--border-color)] pb-2">
                الشارات التسويقية والترويجية
              </h3>

              <div className="space-y-3">
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isBestSeller}
                    onChange={(e) => setIsBestSeller(e.target.checked)}
                    className="h-4 w-4 accent-black"
                  />
                  <span>وسم «الأكثر طلباً» (Best Seller)</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isNewArrival}
                    onChange={(e) => setIsNewArrival(e.target.checked)}
                    className="h-4 w-4 accent-black"
                  />
                  <span>وسم «جديد» (New Arrival)</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isFeaturedHome}
                    onChange={(e) => setIsFeaturedHome(e.target.checked)}
                    className="h-4 w-4 accent-black"
                  />
                  <span>تثبيت في الصفحة الرئيسية للمتجر</span>
                </label>
              </div>
            </div>

            {/* SEO & Auto Translation Notice */}
            <div className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-md p-6 space-y-3 shadow-xs">
              <h3 className="text-sm font-black text-[var(--text-main)] border-b border-[var(--border-color)] pb-2">
                محركات البحث (SEO) والترجمة التلقائية
              </h3>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                يتم توليد الروابط اللطيفة والوسوم الوصفية (Meta Title & Description) تلقائياً باللغتين العربية والإنجليزية بواسطة الذكاء الاصطناعي عند حفظ المنتج.
              </p>
            </div>
          </div>

          {/* Live Mobile Card Preview (5 cols) */}
          <div className="lg:col-span-5 sticky top-24">
            <div className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-md p-5 space-y-4 shadow-xs">
              <span className="text-xs font-black uppercase tracking-wider text-[var(--text-secondary)] block">
                معاينة مباشرة لشكل الكارت في المتجر
              </span>

              <div className="max-w-[280px] mx-auto border border-[var(--border-color)] rounded-sm overflow-hidden bg-white dark:bg-[#111111]">
                <div className="relative aspect-square bg-neutral-100 dark:bg-neutral-800">
                  {uploadedMedia[0]?.url ? (
                    <Image
                      src={uploadedMedia[0].url}
                      alt="Product preview"
                      fill
                      className="object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-neutral-400">
                      {selectedType === 'gift_box' ? (
                        <Gift className="h-12 w-12 stroke-[1.2]" />
                      ) : (
                        <Package className="h-12 w-12 stroke-[1.2]" />
                      )}
                    </div>
                  )}

                  <div className="absolute top-2 start-2 flex flex-col gap-1">
                    {discountPct > 0 && (
                      <span className="bg-black text-white dark:bg-white dark:text-black text-[10px] font-bold px-1.5 py-0.5 rounded-xs">
                        خصم {discountPct}%
                      </span>
                    )}
                    {isBestSeller && (
                      <span className="bg-neutral-900 text-white dark:bg-neutral-100 dark:text-black text-[10px] font-bold px-1.5 py-0.5 rounded-xs">
                        الأكثر طلباً
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-3 space-y-1">
                  <h4 className="text-xs font-bold text-[var(--text-main)] line-clamp-1">
                    {nameAr || 'اسم المنتج سيظهر هنا'}
                  </h4>
                  <p className="text-[11px] text-[var(--text-secondary)] line-clamp-1">
                    {shortDescAr || 'الوصف السريع للمنتج...'}
                  </p>
                  <div className="flex items-center gap-2 pt-1">
                    <span className="text-xs font-black text-[var(--text-main)]">
                      {formatPrice(finalPrice || 250, 'EGP', locale)}
                    </span>
                    {discountPct > 0 && (
                      <span className="text-[10px] text-[var(--text-secondary)] line-through">
                        {formatPrice(numBase, 'EGP', locale)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-12 flex items-center justify-between pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setActiveTab('customization')}
            >
              السابق
            </Button>
            <Button
              type="button"
              variant="primary"
              isLoading={isSaving}
              onClick={() => handleSaveProduct('published')}
              className="gap-2 font-bold px-8"
            >
              <span>حفظ ونشر المنتج في المتجر</span>
              <Check className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
