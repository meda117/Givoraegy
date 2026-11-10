'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  ArrowRight,
  Gift,
  Package,
  Printer,
  Sparkles,
  Plus,
  Trash2,
  Check,
  RefreshCw,
  Search,
  ExternalLink,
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
} from 'lucide-react';
import { collection, doc, setDoc, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { ImageKitUploader, UploadedMediaItem } from '@/components/admin/media/imagekit-uploader';
import { formatPrice } from '@/lib/utils';
import type {
  Locale,
  ProductType,
  GiftBoxAudience,
  GiftBoxItem,
  ProductAttribute,
  PrintedProductCustomization,
  EngravedProductCustomization,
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

  // 1. مسار ونوع المنتج
  const [selectedType, setSelectedType] = useState<ProductType>('gift_box');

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
  const [mainCategory, setMainCategory] = useState<'gift-boxes' | 'trending-gifts'>('gift-boxes');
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

  // 6. مسار بوكسات الهدايا
  const [targetAudience, setTargetAudience] = useState<GiftBoxAudience>('women');
  const [boxContents, setBoxContents] = useState<GiftBoxItem[]>([]);
  const [catalogOptions, setCatalogOptions] = useState<RealCatalogOption[]>([]);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [extItemName, setExtItemName] = useState('');
  const [extItemQty, setExtItemQty] = useState('1');
  const [extItemDesc, setExtItemDesc] = useState('');

  // 7. مسار المنتجات المطبوعة
  const [printedConfig, setPrintedConfig] = useState<PrintedProductCustomization>({
    requiredCustomerText: true,
    textLabel: { ar: 'النص المطلوب طباعته (اسم / عبارة / كود أغنية)', en: 'Custom Text or Name' },
    textMaxLength: 45,
    allowCustomerImage: true,
    imageUploadPrompt: { ar: 'ارفع صورة شخصية أو تصميم عالي الدقة', en: 'Upload high-res photo' },
    printPositions: [
      { id: 'front', label: { ar: 'الجهة الأمامية', en: 'Front Side' }, priceModifier: 0 },
      { id: 'both', label: { ar: 'الجهتان (الأمام والخلف)', en: 'Both Sides' }, priceModifier: 35 },
    ],
    specialInstructionsAllowed: true,
    customizationFee: 0,
  });

  // 8. مسار المنتجات المحفورة بالليزر
  const [engravedConfig, setEngravedConfig] = useState<EngravedProductCustomization>({
    requireNameToEngrave: true,
    nameLabel: { ar: 'الاسم أو الكلمة المطلوب حفرها بالليزر', en: 'Name to Engrave' },
    allowDate: true,
    dateLabel: { ar: 'تاريخ الذكرى السعيدة (اختياري)', en: 'Anniversary Date' },
    fontOptions: [
      { id: 'ruqaa', label: { ar: 'خط رقعة كلاسيكي', en: 'Classic Ruqaa' } },
      { id: 'diwani', label: { ar: 'خط ديواني فخم', en: 'Royal Diwani' } },
      { id: 'naskh', label: { ar: 'خط نسخ عصري', en: 'Modern Naskh' } },
      { id: 'script', label: { ar: 'English Modern Script', en: 'Modern Script' } },
    ],
    engravingPositions: [
      { id: 'outside', label: { ar: 'من الخارج بشكل بارز', en: 'Exterior Face' }, priceModifier: 0 },
      { id: 'inside', label: { ar: 'من الداخل (حفر سري وخاص)', en: 'Interior Secret' }, priceModifier: 25 },
    ],
    allowReferenceImage: true,
    specialInstructionsAllowed: true,
    customizationFee: 0,
  });

  // 9. مسار المتغيرات للمنتجات القياسية
  const [attributes, setAttributes] = useState<ProductAttribute[]>([]);
  const [newAttrName, setNewAttrName] = useState('');

  // حالات الحفظ والتقدم
  const [isSaving, setIsSaving] = useState(false);
  const [savedProductId, setSavedProductId] = useState<string | null>(null);

  // جلب الفئات والمنتجات الحالية من قاعدة البيانات
  useEffect(() => {
    async function loadInitialData() {
      try {
        // Categories
        const catSnap = await getDocs(collection(db, COLLECTIONS.CATEGORIES));
        const cats: CategoryOption[] = catSnap.docs.map((d) => {
          const data = d.data();
          const pNameAr = typeof data.name === 'object' ? data.name?.ar : data.name || '';
          return { id: d.id, nameAr: pNameAr, mainCategory: data.mainCategory || 'gift-boxes' };
        });
        setCategoriesList(cats);

        // Catalog products for box items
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
    const prefix = selectedType === 'gift_box' ? 'GIV-BOX' : selectedType === 'printed' ? 'GIV-PRT' : selectedType === 'engraved' ? 'GIV-ENG' : 'GIV-STD';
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
      quantity: parseInt(extItemQty) || 1,
      order: boxContents.length + 1,
    };
    setBoxContents([...boxContents, newItem]);
    setExtItemName('');
    setExtItemQty('1');
    setExtItemDesc('');
  };

  const addCatalogProductToBox = (prod: RealCatalogOption) => {
    const newItem: GiftBoxItem = {
      id: `cat-${prod.id}-${Date.now()}`,
      source: 'catalog',
      productId: prod.id,
      name: { ar: prod.nameAr, en: prod.nameAr },
      quantity: 1,
      order: boxContents.length + 1,
    };
    setBoxContents([...boxContents, newItem]);
  };

  // المتغيرات
  const addAttribute = () => {
    if (!newAttrName.trim()) return;
    const newId = `attr-${Date.now()}`;
    setAttributes([
      ...attributes,
      {
        id: newId,
        name: { ar: newAttrName.trim(), en: newAttrName.trim() },
        values: [],
      },
    ]);
    setNewAttrName('');
  };

  // الحسابات المالية اللحظية
  const numBase = parseFloat(basePrice) || 0;
  const numDiscount = parseFloat(discountedPrice) || 0;
  const numCost = parseFloat(costPrice) || 0;
  const finalPrice = numDiscount > 0 && numDiscount < numBase ? numDiscount : numBase;
  const profitAmount = finalPrice > 0 && numCost > 0 ? finalPrice - numCost : 0;
  const profitMargin = finalPrice > 0 && numCost > 0 ? Math.round((profitAmount / finalPrice) * 100) : 0;
  const discountPct = numDiscount > 0 && numDiscount < numBase ? Math.round(((numBase - numDiscount) / numBase) * 100) : 0;

  // حفظ المنتج في Firebase مع الترجمة التلقائية التامة في الخلفية
  const handleSaveProduct = async (statusToSet: 'published' | 'draft') => {
    if (!nameAr.trim()) {
      alert('يرجى كتابة اسم المنتج بالعربية');
      return;
    }
    if (!basePrice.trim()) {
      alert('يرجى تحديد سعر البيع الأصلي');
      return;
    }

    setIsSaving(true);
    try {
      // الترجمة الآلية في الخلفية دون أي تدخل من المستخدم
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

      const finalSku = sku.trim() || `GIV-${selectedType.slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-4)}`;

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
        type: selectedType === 'gift_box' ? 'gift-box' : 'physical',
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
      } else if (selectedType === 'printed') {
        productPayload.printedConfig = printedConfig;
      } else if (selectedType === 'engraved') {
        productPayload.engravedConfig = engravedConfig;
      } else if (selectedType === 'standard') {
        productPayload.attributes = attributes;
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
            إضافة منتج وتجربة هدية جديدة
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
                تم حفظ وترجمة ونشر المنتج بنجاح في كتالوج جيفورا!
              </h3>
              <p className="text-xs text-emerald-800 dark:text-emerald-300">
                تم توليد المعرف الرقمي، وترجمة النصوص تلقائياً للإنجليزية، والبيانات جاهزة للعرض الفوري في المتجر.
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
          { id: 'basic', label: '1. المعلومات الأساسية والتصنيف', icon: Package },
          { id: 'media', label: '2. الصور والوسائط', icon: ImageIcon },
          { id: 'pricing', label: '3. الأسعار والمخزون', icon: DollarSign },
          { id: 'customization', label: '4. التخصيص والخيارات', icon: Sparkles },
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
          {/* Step 1: Type Selection */}
          <div className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-md p-6 space-y-4 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-[var(--text-secondary)]">
                نوع الهدية ومسار التخصيص
              </span>
              <span className="text-xs text-[var(--text-secondary)] font-medium">
                يحدد نوع المنتج الخيارات التي يراها العميل عند الطلب
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {[
                {
                  type: 'gift_box' as ProductType,
                  icon: Gift,
                  title: 'بوكس هدايا فاخر',
                  desc: 'مجموعة مجمعة من الهدايا (ورد، شوكولاتة، إكسسوار) مع كارت وتغليف فاخر.',
                },
                {
                  type: 'standard' as ProductType,
                  icon: Package,
                  title: 'منتج قياسي بمتغيرات',
                  desc: 'منتج جاهز بمقاسات أو ألوان متعددة (سلاسل، مجوهرات، حقائب، ساعات).',
                },
                {
                  type: 'printed' as ProductType,
                  icon: Printer,
                  title: 'هدية مطبوعة مخصصة',
                  desc: 'طباعة صورة شخصية للعميل، كود أغنية، تابلوه إكريليك، أو كتابة خاصة.',
                },
                {
                  type: 'engraved' as ProductType,
                  icon: Sparkles,
                  title: 'هدية محفورة بالليزر',
                  desc: 'حفر أسماء أو تواريخ أو كلمات محفورة بالليزر بدقة على المعادن والجلد.',
                },
              ].map((item) => {
                const Icon = item.icon;
                const isSelected = selectedType === item.type;
                return (
                  <button
                    key={item.type}
                    type="button"
                    onClick={() => setSelectedType(item.type)}
                    className={`p-4 rounded-md border text-start cursor-pointer transition-all ${
                      isSelected
                        ? 'border-black dark:border-white bg-black/5 dark:bg-white/5 ring-1 ring-black dark:ring-white shadow-xs'
                        : 'border-[var(--border-color)] bg-[var(--card-bg)] hover:border-black/30 dark:hover:border-white/30'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div
                        className={`w-9 h-9 rounded-sm flex items-center justify-center ${
                          isSelected
                            ? 'bg-black text-white dark:bg-white dark:text-black'
                            : 'bg-neutral-100 dark:bg-neutral-800 text-[var(--text-main)]'
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      {isSelected && <Check className="h-4 w-4 text-black dark:text-white" />}
                    </div>
                    <div className="mt-3">
                      <h3 className="text-sm font-black text-[var(--text-main)]">{item.title}</h3>
                      <p className="text-xs text-[var(--text-secondary)] mt-1 leading-snug">{item.desc}</p>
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
                ✨ الترجمة للإنجليزية تتم تلقائياً في الخلفية
              </span>
            </div>

            <div className="space-y-4">
              <Input
                label="اسم الهدية / المنتج *"
                placeholder="مثال: بوكس الورد وسلسلة الفضة الملكي عيار 925"
                value={nameAr}
                onChange={(e) => setNameAr(e.target.value)}
                required
              />

              <Textarea
                label="الوصف التسويقي السريع (يظهر أسفل الاسم في صفحة المنتج والكروت)"
                placeholder="سطرين يوضحوا فكرة الهدية وسحر تقديمها لمن تحب..."
                value={shortDescAr}
                onChange={(e) => setShortDescAr(e.target.value)}
                rows={2}
              />

              <Textarea
                label="الوصف التفصيلي والقصة (محتويات العلبة، الخامات، المقاسات، والتغليف)"
                placeholder="اكتب كل تفاصيل ومميزات الهدية بالتفصيل: نوع المعدن، التغليف الفاخر، الشوكولاتة البلجيكية، طريقة التوصيل..."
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
                  onChange={(e) => setMainCategory(e.target.value as any)}
                  className="w-full h-11 rounded-sm border border-[var(--border-color)] bg-[var(--bg-main)] px-3 text-xs font-bold"
                >
                  <option value="gift-boxes">بوكسات الهدايا (Gift Boxes)</option>
                  <option value="trending-gifts">هدايا تريندي ومخصصة (Trending Gifts)</option>
                </select>
              </div>

              {categoriesList.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-[var(--text-main)]">
                    الفئة الفرعية
                  </label>
                  <select
                    value={selectedCategoryId}
                    onChange={(e) => setSelectedCategoryId(e.target.value)}
                    className="w-full h-11 rounded-sm border border-[var(--border-color)] bg-[var(--bg-main)] px-3 text-xs font-bold"
                  >
                    <option value="">بدون فئة فرعية محددة</option>
                    {categoriesList.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.nameAr}
                      </option>
                    ))}
                  </select>
                </div>
              )}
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
                  ارفع صور وفيديوهات حقيقية للهدية بجودة فائقة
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

                    {/* Cover Badge */}
                    {media.isCover && (
                      <span className="absolute top-2 start-2 bg-black text-white dark:bg-white dark:text-black text-[10px] font-black px-2 py-0.5 rounded-xs shadow-md">
                        صورة الغلاف
                      </span>
                    )}

                    {/* Overlay Action Buttons */}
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

          {/* Tab 2 Navigation */}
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
                التسعير والربحية والمخزون
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                تحديد سعر البيع وسعر الخصم وتكلفة الإنتاج
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input
                label="سعر البيع الأصلي (ج.م) *"
                type="number"
                placeholder="650"
                value={basePrice}
                onChange={(e) => setBasePrice(e.target.value)}
                required
              />

              <Input
                label="سعر الخصم / العرض (اختياري)"
                type="number"
                placeholder="550"
                value={discountedPrice}
                onChange={(e) => setDiscountedPrice(e.target.value)}
                hint={discountPct > 0 ? `نسبة الخصم المحسوبة: ${discountPct}%` : undefined}
              />

              <Input
                label="تكلفة المنتج عليك (لحساب الربح)"
                type="number"
                placeholder="320"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
              />
            </div>

            {/* Profit Calculation Highlight Banner */}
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
                    placeholder="GIV-BOX-101"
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

          {/* Tab 3 Navigation */}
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
          {selectedType === 'gift_box' && (
            <div className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-md p-6 space-y-5 shadow-xs">
              <div className="border-b border-[var(--border-color)] pb-3">
                <h2 className="text-base font-black text-[var(--text-main)]">
                  محتويات بوكس الهدية وتحديد الفئة المستهدفة
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  حدد ما يحتويه هذا البوكس ومن تناسبه هذه الهدية
                </p>
              </div>

              <div className="space-y-3">
                <label className="text-xs font-bold text-[var(--text-main)] block">
                  الفئة المستهدفة للبوكس
                </label>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: 'women' as GiftBoxAudience, label: 'هدايا نسائية / للبنات' },
                    { id: 'men' as GiftBoxAudience, label: 'هدايا رجالية فاخرة' },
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
              <div className="space-y-3 pt-3 border-t border-[var(--border-color)]">
                <label className="text-xs font-bold text-[var(--text-main)] block">
                  عناصر ومكونات البوكس المجمعة ({boxContents.length})
                </label>

                {boxContents.length > 0 ? (
                  <div className="space-y-2">
                    {boxContents.map((item, idx) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between p-3 rounded-sm border border-[var(--border-color)] bg-[var(--bg-secondary)]"
                      >
                        <div className="flex items-center gap-3">
                          <span className="w-6 h-6 rounded-full bg-[var(--text-main)] text-[var(--bg-main)] flex items-center justify-center text-xs font-bold">
                            {idx + 1}
                          </span>
                          <div>
                            <p className="text-xs font-bold text-[var(--text-main)]">{item.name.ar}</p>
                            {item.description?.ar && (
                              <p className="text-[11px] text-[var(--text-secondary)]">{item.description.ar}</p>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-xs font-bold px-2 py-0.5 rounded-xs bg-[var(--card-bg)] border border-[var(--border-color)]">
                            العدد: {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => setBoxContents(boxContents.filter((b) => b.id !== item.id))}
                            className="p-1 text-red-500 hover:text-red-700"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[var(--text-secondary)] italic">
                    لم تتم إضافة أي مكونات بعد إلى محتويات البوكس. أضف عناصر يدوية أو اختر من الكتالوج بالأسفل.
                  </p>
                )}

                {/* Add Manual Item Input */}
                <div className="p-4 rounded-sm border border-dashed border-[var(--border-color)] space-y-3 bg-[var(--bg-main)]">
                  <span className="text-xs font-bold text-[var(--text-main)] block">
                    + إضافة مكون يدوي للبوكس (مثل: شوكولاتة بلجيكية، كارت إهداء، إضاءة ليد)
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <Input
                      placeholder="اسم المكون (مثال: برطمان كاندي)"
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
                    <Button type="button" onClick={addExternalItemToBox} size="md">
                      إضافة للبوكس
                    </Button>
                  </div>
                </div>

                {/* Pick from real catalog */}
                {catalogOptions.length > 0 && (
                  <div className="space-y-2 pt-2">
                    <span className="text-xs font-bold text-[var(--text-secondary)] block">
                      أو أضف منتج من الكتالوج الحالي ليكون ضمن مكونات هذا البوكس:
                    </span>
                    <div className="flex gap-2 overflow-x-auto pb-2">
                      {catalogOptions.slice(0, 6).map((cProd) => (
                        <button
                          key={cProd.id}
                          type="button"
                          onClick={() => addCatalogProductToBox(cProd)}
                          className="px-3 py-1.5 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] hover:border-black text-xs font-bold flex items-center gap-2 flex-shrink-0"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>{cProd.nameAr}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {selectedType === 'printed' && (
            <div className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-md p-6 space-y-4 shadow-xs">
              <div className="border-b border-[var(--border-color)] pb-3">
                <h2 className="text-base font-black text-[var(--text-main)]">
                  خيارات الطباعة المخصصة
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  تحكم فيما يطلبه النظام من العميل قبل إضافة الهدية للسلة
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="flex items-center gap-3 p-3 rounded-sm border border-[var(--border-color)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={printedConfig.allowCustomerImage}
                    onChange={(e) => setPrintedConfig({ ...printedConfig, allowCustomerImage: e.target.checked })}
                    className="h-4 w-4 accent-black"
                  />
                  <div>
                    <p className="text-xs font-bold text-[var(--text-main)]">السماح برفع صورة شخصية</p>
                    <p className="text-[11px] text-[var(--text-secondary)]">يطلب من العميل إرفاق صورة عالية الدقة للطباعة</p>
                  </div>
                </label>

                <label className="flex items-center gap-3 p-3 rounded-sm border border-[var(--border-color)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={printedConfig.requiredCustomerText}
                    onChange={(e) => setPrintedConfig({ ...printedConfig, requiredCustomerText: e.target.checked })}
                    className="h-4 w-4 accent-black"
                  />
                  <div>
                    <p className="text-xs font-bold text-[var(--text-main)]">طلب نص أو إهداء كتابي</p>
                    <p className="text-[11px] text-[var(--text-secondary)]">إدخال اسم أو كود أغنية Spotify أو عبارة حب</p>
                  </div>
                </label>
              </div>
            </div>
          )}

          {selectedType === 'engraved' && (
            <div className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-md p-6 space-y-4 shadow-xs">
              <div className="border-b border-[var(--border-color)] pb-3">
                <h2 className="text-base font-black text-[var(--text-main)]">
                  خيارات الحفر بالليزر
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  تحديد إعدادات حفر الأسماء والتواريخ على المجوهرات والمنتجات
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="flex items-center gap-3 p-3 rounded-sm border border-[var(--border-color)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={engravedConfig.requireNameToEngrave}
                    onChange={(e) => setEngravedConfig({ ...engravedConfig, requireNameToEngrave: e.target.checked })}
                    className="h-4 w-4 accent-black"
                  />
                  <div>
                    <p className="text-xs font-bold text-[var(--text-main)]">طلب اسم للحفر بالليزر</p>
                    <p className="text-[11px] text-[var(--text-secondary)]">يحدد العميل الاسم المطلوب نقشه على القطعة</p>
                  </div>
                </label>

                <label className="flex items-center gap-3 p-3 rounded-sm border border-[var(--border-color)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={engravedConfig.allowDate}
                    onChange={(e) => setEngravedConfig({ ...engravedConfig, allowDate: e.target.checked })}
                    className="h-4 w-4 accent-black"
                  />
                  <div>
                    <p className="text-xs font-bold text-[var(--text-main)]">السماح بإضافة تاريخ ذكرى</p>
                    <p className="text-[11px] text-[var(--text-secondary)]">تاريخ خطوبة أو زواج أو مناسبة خاصة</p>
                  </div>
                </label>
              </div>
            </div>
          )}

          {selectedType === 'standard' && (
            <div className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-md p-6 space-y-4 shadow-xs">
              <div className="border-b border-[var(--border-color)] pb-3">
                <h2 className="text-base font-black text-[var(--text-main)]">
                  متغيرات وخيارات المنتج (المقاسات والألوان)
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  إضافة خصائص للمنتج ليختار منها المشتري
                </p>
              </div>

              <div className="flex gap-2">
                <Input
                  placeholder="اسم الخاصية (مثال: المقاس، اللون، الخامة)"
                  value={newAttrName}
                  onChange={(e) => setNewAttrName(e.target.value)}
                />
                <Button type="button" onClick={addAttribute} size="md">
                  إضافة خاصية
                </Button>
              </div>

              {attributes.length > 0 && (
                <div className="space-y-2 pt-2">
                  {attributes.map((attr) => (
                    <div key={attr.id} className="p-3 border border-[var(--border-color)] rounded-sm flex items-center justify-between">
                      <span className="text-xs font-bold text-[var(--text-main)]">{attr.name.ar}</span>
                      <button
                        type="button"
                        onClick={() => setAttributes(attributes.filter((a) => a.id !== attr.id))}
                        className="text-red-500 hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab 4 Navigation */}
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
          {/* Settings & SEO Details (7 cols) */}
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
                  <span>وسم «الأكتر طلباً» (Best Seller)</span>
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
                يتم إنشاء رابط SEO الصديق لمحركات البحث وترجمة جميع النصوص العربية للغة الإنجليزية فور الضغط على حفظ باستخدام خوادم الترجمة العصبية المتقدمة.
              </p>
              <div className="p-3 bg-[var(--bg-secondary)] rounded-sm border border-[var(--border-color)] text-xs font-mono">
                <span className="text-[var(--text-secondary)]">الرابط المتوقع: </span>
                <span className="text-[var(--text-main)] font-bold">
                  /products/{nameAr ? nameAr.trim().replace(/\s+/g, '-').slice(0, 30) : 'product-slug'}
                </span>
              </div>
            </div>

            {/* Tab 5 Navigation */}
            <div className="flex items-center justify-between pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => setActiveTab('customization')}
              >
                السابق
              </Button>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  isLoading={isSaving}
                  onClick={() => handleSaveProduct('draft')}
                >
                  حفظ كمسودة
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  isLoading={isSaving}
                  onClick={() => handleSaveProduct('published')}
                  className="font-bold px-6"
                >
                  حفظ ونشر المنتج
                </Button>
              </div>
            </div>
          </div>

          {/* Right Column: Live Store Card Preview (5 cols) */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-[var(--card-bg)] border border-[var(--border-color)] rounded-md p-6 space-y-4 shadow-xs sticky top-24">
              <span className="text-xs font-black uppercase tracking-wider text-[var(--text-secondary)] block">
                معاينة حية لكارت الهدية بالمتجر
              </span>

              <div className="rounded-md border border-[var(--border-color)] p-4 bg-[var(--bg-main)] space-y-3">
                <div className="aspect-square rounded-sm bg-neutral-100 dark:bg-neutral-800 relative overflow-hidden flex items-center justify-center">
                  {uploadedMedia.length > 0 ? (
                    <Image
                      src={uploadedMedia.find((m) => m.isCover)?.url || uploadedMedia[0].url}
                      alt="Preview"
                      fill
                      className="object-cover"
                    />
                  ) : (
                    <Gift className="h-12 w-12 text-neutral-400 stroke-[1.2]" />
                  )}

                  {/* Badge Preview */}
                  <div className="absolute top-2.5 start-2.5 flex flex-col gap-1">
                    {discountPct > 0 && (
                      <span className="bg-red-600 text-white text-[10px] font-black px-2 py-0.5 rounded-xs">
                        {discountPct}% خصم
                      </span>
                    )}
                    {isBestSeller && (
                      <span className="bg-[#FBBC04] text-neutral-950 text-[10px] font-black px-2 py-0.5 rounded-xs">
                        الأكتر طلباً
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <h4 className="text-sm font-extrabold text-[var(--text-main)] line-clamp-1">
                    {nameAr || 'اسم الهدية الفاخرة'}
                  </h4>
                  <p className="text-[11px] text-[var(--text-secondary)] line-clamp-1 mt-0.5">
                    {shortDescAr || 'الوصف التسويقي الجذاب للهدية'}
                  </p>
                  <div className="flex items-baseline gap-2 mt-2">
                    <span className="text-base font-black text-[var(--text-main)]">
                      {formatPrice(finalPrice || 650, 'EGP', locale)}
                    </span>
                    {numDiscount > 0 && numDiscount < numBase && (
                      <span className="text-xs text-[var(--text-secondary)] line-through">
                        {formatPrice(numBase, 'EGP', locale)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
