'use client';
import { useState, useEffect, useMemo, Suspense } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import {
  Gift,
  Package,
  Plus,
  Trash2,
  Check,
  Search,
  CheckCircle2,
  Layers,
  Eye,
  Tag,
  TrendingUp,
  Image as ImageIcon,
  ChevronLeft,
  ChevronRight,
  Palette,
  Shapes,
  Gem,
  Printer,
  PenTool,
  X,
  Upload,
  Ruler,
  Globe,
  Share2,
  Loader2,
  SlidersHorizontal,
  Video,
  ExternalLink,
} from 'lucide-react';
import { collection, doc, setDoc, getDoc, getDocs } from 'firebase/firestore';
import { db, adminClientDb, adminAuth } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getAdminAuthHeaders } from '@/lib/firebase/admin-client-headers';
import { getMainCategories, DEFAULT_MAIN_CATEGORIES } from '@/lib/firebase/categories';
import { invalidateCache } from '@/lib/cache/admin-cache';
import { generateCleanProductSlug } from '@/lib/utils/short-slug';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ImageKitUploader, UploadedMediaItem } from '@/components/admin/media/imagekit-uploader';
import { uploadToImageKit } from '@/lib/imagekit/service';
import { formatPrice, cn } from '@/lib/utils';
import type {
  Locale,
  MainCategoryConfig,
  GiftBoxItem,
  ProductVariationItem,
  ProductSocialVideo,
  SocialVideoPlatform,
} from '@/types';

interface CatalogProductOption {
  id: string;
  nameAr: string;
  price: number;
  image?: string;
  mainCategory: string;
  categoryId?: string;
  type?: string;
}

interface UploadedMedia {
  url: string;
  fileId: string;
  name: string;
  fileType?: string;
  isCover?: boolean;
}

type StepKey = 'basics' | 'images' | 'details' | 'seo';

// Recursively remove any undefined keys/values so Firestore setDoc never rejects the payload
function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((v) => v !== undefined)
      .map((v) => stripUndefinedDeep(v)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

// Clean reusable editor for any variant category (Colors / Sizes / Materials / Shapes / Custom)
function VariantGroupEditor({
  title,
  placeholder,
  icon: Icon,
  items,
  onAdd,
  onRemove,
  onUpdateDetails,
  basePriceDisplay,
  customTitle,
  onCustomTitleChange,
  showDetails = false,
  detailsPlaceholder,
}: {
  title: string;
  placeholder: string;
  icon: any;
  items: ProductVariationItem[];
  onAdd: (item: ProductVariationItem) => void;
  onRemove: (id: string) => void;
  onUpdateDetails?: (id: string, details: string) => void;
  basePriceDisplay: number;
  customTitle?: string;
  onCustomTitleChange?: (val: string) => void;
  showDetails?: boolean;
  detailsPlaceholder?: string;
}) {
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [details, setDetails] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [uploading, setUploading] = useState(false);

  const handleFile = async (file: File) => {
    setUploading(true);
    try {
      const res = await uploadToImageKit(file, '/givora/products/variants', file.name);
      if (res?.url) setImageUrl(res.url);
    } catch (err) {
      console.error('Variant image upload failed:', err);
      alert('فشل رفع الصورة، جرب تاني');
    } finally {
      setUploading(false);
    }
  };

  const handleAdd = () => {
    if (!name.trim()) return;
    const priceNum = parseFloat(price);
    onAdd({
      id: `var_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim(),
      price: !isNaN(priceNum) && priceNum > 0 ? priceNum : null,
      ...(imageUrl ? { imageUrl } : {}),
      ...(showDetails && details.trim() ? { details: details.trim() } : {}),
    });
    setName('');
    setPrice('');
    setDetails('');
    setImageUrl('');
  };

  return (
    <div className="p-4 sm:p-5 rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)]/40 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[var(--border-color)]">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-md bg-[var(--text-main)] text-[var(--bg-main)] flex items-center justify-center flex-shrink-0">
            <Icon className="h-4 w-4" />
          </div>
          <div>
            <h4 className="text-sm font-black text-[var(--text-main)]">{title}</h4>
            <p className="text-[11px] text-[var(--text-secondary)]">
              أضف الاسم — السعر والصورة اختياريين (لو مضفتش سعر بيفضل بسعر المنتج الأساسي)
            </p>
          </div>
        </div>
        <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[var(--card-bg)] border border-[var(--border-color)] text-[var(--text-secondary)] self-start sm:self-auto">
          {items.length} خيار
        </span>
      </div>

      {onCustomTitleChange !== undefined && (
        <Input
          label="اسم القسم اللي هيظهر للعميل (مثال: نوع التغليف، الإضافات...)"
          placeholder="الإضافات / الخيارات المتاحة"
          value={customTitle || ''}
          onChange={(e) => onCustomTitleChange(e.target.value)}
        />
      )}

      {/* Quick single-row add form */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
        <div className="sm:col-span-5">
          <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1">
            الاسم *
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAdd();
              }
            }}
            placeholder={placeholder}
            className="w-full h-10 px-3 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--text-main)]"
          />
        </div>

        <div className="sm:col-span-3">
          <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1">
            سعر مخصص (اختياري)
          </label>
          <div className="relative">
            <input
              type="number"
              min="0"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAdd();
                }
              }}
              placeholder={basePriceDisplay > 0 ? `${basePriceDisplay}` : 'الأساسي'}
              className="w-full h-10 px-3 pe-10 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--text-main)]"
            />
            <span className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[11px] text-[var(--text-secondary)]">
              ج.م
            </span>
          </div>
        </div>

        <div className="sm:col-span-2">
          <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1">
            صورة (اختياري)
          </label>
          <label className="h-10 px-2.5 rounded-sm border border-dashed border-[var(--border-color)] bg-[var(--card-bg)] hover:border-[var(--text-main)] transition-colors flex items-center justify-center gap-1.5 cursor-pointer text-xs font-bold text-[var(--text-secondary)]">
            {uploading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : imageUrl ? (
              <div className="flex items-center gap-1.5">
                <div className="relative w-6 h-6 rounded-xs overflow-hidden">
                  <Image src={imageUrl} alt="" fill className="object-cover" />
                </div>
                <span className="text-emerald-600 dark:text-emerald-400">تم</span>
              </div>
            ) : (
              <>
                <Upload className="h-3.5 w-3.5" />
                <span>رفع</span>
              </>
            )}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              disabled={uploading}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
                e.target.value = '';
              }}
            />
          </label>
        </div>

        <div className="sm:col-span-2">
          <Button
            type="button"
            variant="primary"
            size="md"
            fullWidth
            onClick={handleAdd}
            disabled={!name.trim() || uploading}
            leftIcon={<Plus className="h-4 w-4" />}
          >
            إضافة
          </Button>
        </div>
      </div>

      {/* Optional details input (e.g. Material Details) */}
      {showDetails && (
        <div>
          <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1">
            تفاصيل الخامة (اختياري — تظهر للعميل تحت الخامات في صفحة المنتج)
          </label>
          <input
            type="text"
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAdd();
              }
            }}
            placeholder={detailsPlaceholder || 'مثال: ستانلس أصلي مقاوم للصدأ لا يتغير لونه مع المياه...'}
            className="w-full h-10 px-3 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--text-main)]"
          />
        </div>
      )}

      {/* Added items list */}
      {items.length > 0 && (
        <div className={cn('grid gap-2.5 pt-2', showDetails ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3')}>
          {items.map((item, idx) => {
            const itemKey = item.id || String(idx);
            return (
              <div
                key={itemKey}
                className="p-2.5 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] space-y-2"
              >
                <div className="flex items-center gap-2.5">
                  {item.imageUrl ? (
                    <div className="relative w-10 h-10 rounded-xs overflow-hidden flex-shrink-0 border border-[var(--border-color)]">
                      <Image src={item.imageUrl} alt={item.name} fill className="object-cover" />
                    </div>
                  ) : (
                    <div className="w-10 h-10 rounded-xs bg-[var(--bg-secondary)] flex items-center justify-center flex-shrink-0 text-[var(--text-secondary)]">
                      <Icon className="h-4 w-4" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-extrabold text-[var(--text-main)] truncate">{item.name}</p>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      {item.price && item.price > 0
                        ? `${item.price.toLocaleString('ar-EG')} ج.م`
                        : 'نفس سعر المنتج'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemove(itemKey)}
                    className="p-1 text-[var(--text-secondary)] hover:text-red-500 transition-colors cursor-pointer"
                    aria-label="حذف"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {showDetails && onUpdateDetails && (
                  <input
                    type="text"
                    value={item.details || ''}
                    onChange={(e) => onUpdateDetails(itemKey, e.target.value)}
                    placeholder="تفاصيل الخامة (اختياري)..."
                    className="w-full h-8 px-2.5 rounded-xs border border-[var(--border-color)] bg-[var(--bg-secondary)]/50 text-xs text-[var(--text-main)] focus:outline-none focus:border-[var(--text-main)]"
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ProductFormInner() {
  const searchParams = useSearchParams();
  const editId = searchParams.get('edit');
  const locale: Locale = 'ar';

  const [isLoadingEdit, setIsLoadingEdit] = useState(!!editId);
  const [step, setStep] = useState<StepKey>('basics');
  const [selectedType, setSelectedType] = useState<'gift_box' | 'standard'>('gift_box');

  // Basics
  const [nameAr, setNameAr] = useState('');
  const [shortDescAr, setShortDescAr] = useState('');
  const [fullDescAr, setFullDescAr] = useState('');

  // Pricing & Stock
  const [costPrice, setCostPrice] = useState('');
  const [basePrice, setBasePrice] = useState('');
  const [discountedPrice, setDiscountedPrice] = useState('');
  const [inventory, setInventory] = useState('20');

  // Categories & Badges
  const [availableMainCats, setAvailableMainCats] = useState<MainCategoryConfig[]>(DEFAULT_MAIN_CATEGORIES);
  const [mainCategory, setMainCategory] = useState<string>('gift-boxes');
  const [selectedSubCategory, setSelectedSubCategory] = useState<string>('');
  const [isBestSeller, setIsBestSeller] = useState(false);
  const [isNewArrival, setIsNewArrival] = useState(true);
  const [isFeaturedHome, setIsFeaturedHome] = useState(false);
  const [showLiveViewers, setShowLiveViewers] = useState(true);

  // Media & Social Videos ("شوف المنتج على الطبيعة")
  const [uploadedMedia, setUploadedMedia] = useState<UploadedMedia[]>([]);
  const [socialVideos, setSocialVideos] = useState<ProductSocialVideo[]>([]);
  const [newVideoPlatform, setNewVideoPlatform] = useState<SocialVideoPlatform>('facebook');
  const [newVideoUrl, setNewVideoUrl] = useState('');

  // Gift Box Contents
  const [boxContents, setBoxContents] = useState<GiftBoxItem[]>([]);
  const [boxSourceTab, setBoxSourceTab] = useState<'catalog' | 'manual'>('catalog');
  const [catalogOptions, setCatalogOptions] = useState<CatalogProductOption[]>([]);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogCatFilter, setCatalogCatFilter] = useState<string>('all');
  const [extItemName, setExtItemName] = useState('');
  const [extItemQty, setExtItemQty] = useState('1');
  const [extItemImage, setExtItemImage] = useState('');
  const [isUploadingExtImg, setIsUploadingExtImg] = useState(false);

  // Standard Product Options
  const [hasColors, setHasColors] = useState(false);
  const [colors, setColors] = useState<ProductVariationItem[]>([]);

  const [hasSizes, setHasSizes] = useState(false);
  const [sizes, setSizes] = useState<ProductVariationItem[]>([]);

  const [hasMaterials, setHasMaterials] = useState(false);
  const [materials, setMaterials] = useState<ProductVariationItem[]>([]);

  const [hasShapes, setHasShapes] = useState(false);
  const [shapes, setShapes] = useState<ProductVariationItem[]>([]);

  const [hasCustomOptions, setHasCustomOptions] = useState(false);
  const [customOptionsLabel, setCustomOptionsLabel] = useState('الإضافات والخيارات');
  const [customOptions, setCustomOptions] = useState<ProductVariationItem[]>([]);

  // Customization capabilities (Print / Engrave)
  const [isPrintable, setIsPrintable] = useState(false);
  const [maxPhotos, setMaxPhotos] = useState('1');
  const [isEngravable, setIsEngravable] = useState(false);
  const [engravingCharLimit, setEngravingCharLimit] = useState('40');

  // SEO
  const [seoTitleAr, setSeoTitleAr] = useState('');
  const [seoDescAr, setSeoDescAr] = useState('');
  const [seoKeywordsInput, setSeoKeywordsInput] = useState('');

  // Save states
  const [isSaving, setIsSaving] = useState(false);
  const [savedProductId, setSavedProductId] = useState<string | null>(null);
  const [savedProductSlug, setSavedProductSlug] = useState<string>('');
  const [savedProductName, setSavedProductName] = useState<string>('');

  // Reset all fields cleanly to Step 1 so admin can immediately add another product
  const resetFormForNextProduct = () => {
    setStep('basics');
    setNameAr('');
    setShortDescAr('');
    setFullDescAr('');
    setCostPrice('');
    setBasePrice('');
    setDiscountedPrice('');
    setInventory('20');
    setSelectedSubCategory('');
    setIsBestSeller(false);
    setIsNewArrival(true);
    setIsFeaturedHome(false);
    setShowLiveViewers(true);
    setUploadedMedia([]);
    setSocialVideos([]);
    setNewVideoPlatform('facebook');
    setNewVideoUrl('');
    setBoxContents([]);
    setExtItemName('');
    setExtItemQty('1');
    setExtItemImage('');
    setHasColors(false);
    setColors([]);
    setHasSizes(false);
    setSizes([]);
    setHasMaterials(false);
    setMaterials([]);
    setHasShapes(false);
    setShapes([]);
    setHasCustomOptions(false);
    setCustomOptionsLabel('الإضافات والخيارات');
    setCustomOptions([]);
    setIsPrintable(false);
    setMaxPhotos('1');
    setIsEngravable(false);
    setEngravingCharLimit('40');
    setSeoTitleAr('');
    setSeoDescAr('');
    setSeoKeywordsInput('');
  };

  // Load main categories + existing catalog products (+ existing product if editing)
  useEffect(() => {
    async function loadInitial() {
      try {
        const mainCats = await getMainCategories();
        if (mainCats && mainCats.length > 0) {
          setAvailableMainCats(mainCats);
        }

        const prodSnap = await getDocs(collection(db, COLLECTIONS.PRODUCTS));
        const prods: CatalogProductOption[] = prodSnap.docs
          .filter((d) => d.id !== editId)
          .map((d) => {
            const data = d.data();
            const pNameAr = typeof data.name === 'object' ? data.name?.ar : data.name || '';
            const firstImg = data.images?.find((i: any) => i.isCover) || data.images?.[0];
            return {
              id: d.id,
              nameAr: pNameAr,
              price: data.discountedPrice && data.discountedPrice < (data.basePrice ?? 0)
                ? data.discountedPrice
                : (data.basePrice ?? data.price ?? 0),
              image: typeof firstImg === 'string' ? firstImg : firstImg?.url || '',
              mainCategory: data.mainCategory || (data.type === 'gift_box' ? 'gift-boxes' : 'trending-gifts'),
              categoryId: data.categoryId || data.subCategory || '',
              type: data.productType || data.type || 'standard',
            };
          });
        setCatalogOptions(prods);

        // If editing an existing product, populate all fields
        if (editId) {
          const snap = await getDoc(doc(db, COLLECTIONS.PRODUCTS, editId));
          if (snap.exists()) {
            const p = snap.data();
            const pType = p.productType === 'gift_box' || p.type === 'gift_box' || p.type === 'gift-box'
              ? 'gift_box'
              : 'standard';
            setSelectedType(pType);
            setNameAr(typeof p.name === 'object' ? p.name?.ar || '' : p.name || '');
            setShortDescAr(typeof p.shortDescription === 'object' ? p.shortDescription?.ar || '' : p.shortDescription || '');
            setFullDescAr(typeof p.description === 'object' ? p.description?.ar || '' : p.description || '');
            setBasePrice(p.basePrice ? String(p.basePrice) : '');
            setDiscountedPrice(p.discountedPrice ? String(p.discountedPrice) : '');
            setCostPrice(p.costPrice ? String(p.costPrice) : '');
            setInventory(p.inventory !== undefined ? String(p.inventory) : '20');
            setMainCategory(p.mainCategory || (pType === 'gift_box' ? 'gift-boxes' : 'trending-gifts'));
            setSelectedSubCategory(p.categoryId || p.subCategory || '');
            setIsBestSeller(!!p.isBestSeller);
            setIsNewArrival(!!p.isNewArrival);
            setIsFeaturedHome(!!p.isFeatured);
            setShowLiveViewers(p.showLiveViewers !== false);

            if (Array.isArray(p.images)) {
              setUploadedMedia(
                p.images.map((img: any, idx: number) => ({
                  url: typeof img === 'string' ? img : img.url,
                  fileId: img.fileId || img.imagekitFileId || `img_${idx}`,
                  name: img.name || `صورة ${idx + 1}`,
                  isCover: img.isCover ?? idx === 0,
                }))
              );
            }

            if (Array.isArray(p.socialVideos)) {
              setSocialVideos(
                p.socialVideos
                  .filter((v: any) => v && v.platform && v.url)
                  .map((v: any, idx: number) => ({
                    id: v.id || `vid_${idx}`,
                    platform: v.platform as SocialVideoPlatform,
                    url: String(v.url),
                  }))
              );
            }

            if (Array.isArray(p.boxContents)) setBoxContents(p.boxContents);

            setHasColors(!!p.hasColors && Array.isArray(p.colors) && p.colors.length > 0);
            setColors(Array.isArray(p.colors) ? p.colors : []);

            setHasSizes(!!p.hasSizes && Array.isArray(p.sizes) && p.sizes.length > 0);
            setSizes(Array.isArray(p.sizes) ? p.sizes : []);

            setHasMaterials(!!p.hasMaterials && Array.isArray(p.materials) && p.materials.length > 0);
            setMaterials(Array.isArray(p.materials) ? p.materials : []);

            setHasShapes(!!p.hasShapes && Array.isArray(p.shapes) && p.shapes.length > 0);
            setShapes(Array.isArray(p.shapes) ? p.shapes : []);

            setHasCustomOptions(!!p.hasCustomOptions && Array.isArray(p.customOptions) && p.customOptions.length > 0);
            setCustomOptionsLabel(p.customOptionsLabel || 'الإضافات والخيارات');
            setCustomOptions(Array.isArray(p.customOptions) ? p.customOptions : []);

            setIsPrintable(!!p.isPrintable);
            setMaxPhotos(p.maxPhotos ? String(p.maxPhotos) : '1');
            setIsEngravable(!!p.isEngravable);
            setEngravingCharLimit(p.engravingCharLimit ? String(p.engravingCharLimit) : '40');

            if (p.seo) {
              const sTitle = typeof p.seo.title === 'object' ? p.seo.title?.ar : p.seo.title;
              const sDesc = typeof p.seo.description === 'object' ? p.seo.description?.ar : p.seo.description;
              setSeoTitleAr(sTitle || '');
              setSeoDescAr(sDesc || '');
              if (Array.isArray(p.seo.keywords)) {
                setSeoKeywordsInput(p.seo.keywords.join('، '));
              }
            }
          }
        }
      } catch (err) {
        console.warn('Error loading initial product form data:', err);
      } finally {
        setIsLoadingEdit(false);
      }
    }
    loadInitial();
  }, [editId]);

  // Keep mainCategory synced when switching product type (only if creating new)
  const handleSelectType = (type: 'gift_box' | 'standard') => {
    setSelectedType(type);
    if (type === 'gift_box') {
      setMainCategory('gift-boxes');
      setSelectedSubCategory('');
    } else if (mainCategory === 'gift-boxes') {
      const nonBoxCat = availableMainCats.find((c) => c.slug !== 'gift-boxes');
      setMainCategory(nonBoxCat?.slug || 'trending-gifts');
      setSelectedSubCategory('');
    }
  };

  // Subcategories for the currently selected main category
  const activeMainCatObj = useMemo(() => {
    const targetSlug = selectedType === 'gift_box' ? 'gift-boxes' : mainCategory;
    return availableMainCats.find((c) => c.slug === targetSlug || c.id === targetSlug);
  }, [availableMainCats, mainCategory, selectedType]);

  const activeSubcategories = activeMainCatObj?.subcategories || [];

  // Group catalog products cleanly by main category for the Box Contents picker
  const groupedCatalogProducts = useMemo(() => {
    const filtered = catalogOptions.filter((p) => {
      const matchesSearch = !catalogSearch.trim() || p.nameAr.toLowerCase().includes(catalogSearch.toLowerCase());
      const matchesCat = catalogCatFilter === 'all' || p.mainCategory === catalogCatFilter;
      return matchesSearch && matchesCat;
    });

    const groups: Record<string, { catLabel: string; items: CatalogProductOption[] }> = {};
    for (const prod of filtered) {
      const catKey = prod.mainCategory || 'other';
      const catObj = availableMainCats.find((c) => c.slug === catKey || c.id === catKey);
      const catLabel = catObj?.name?.ar || (catKey === 'gift-boxes' ? 'بوكسات الهدايا' : catKey === 'trending-gifts' ? 'هدايا تريندي' : 'منتجات أخرى');
      if (!groups[catKey]) groups[catKey] = { catLabel, items: [] };
      groups[catKey].items.push(prod);
    }
    return Object.entries(groups);
  }, [catalogOptions, catalogSearch, catalogCatFilter, availableMainCats]);

  // Financial & Discount live calculations
  const numBase = parseFloat(basePrice) || 0;
  const numDiscount = parseFloat(discountedPrice) || 0;
  const numCost = parseFloat(costPrice) || 0;
  const hasValidDiscount = numDiscount > 0 && numBase > 0 && numDiscount < numBase;
  const finalSalePrice = hasValidDiscount ? numDiscount : numBase;
  const discountPct = hasValidDiscount ? Math.round(((numBase - numDiscount) / numBase) * 100) : 0;
  const profitAmount = finalSalePrice > 0 && numCost > 0 ? finalSalePrice - numCost : 0;
  const profitMargin = finalSalePrice > 0 && numCost > 0 ? Math.round((profitAmount / finalSalePrice) * 100) : 0;

  // Media helpers
  const handleMediaUpload = (item: UploadedMediaItem) => {
    setUploadedMedia((prev) => [
      ...prev,
      {
        url: item.url,
        fileId: item.fileId,
        name: item.name,
        fileType: item.fileType,
        isCover: prev.length === 0,
      },
    ]);
  };

  const setCoverImage = (idx: number) => {
    setUploadedMedia((prev) => prev.map((m, i) => ({ ...m, isCover: i === idx })));
  };

  const removeMedia = (idx: number) => {
    setUploadedMedia((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      if (next.length > 0 && !next.some((m) => m.isCover)) next[0].isCover = true;
      return next;
    });
  };

  // Social Video ("شوف المنتج على الطبيعة") helpers
  const detectPlatformFromUrl = (rawUrl: string): SocialVideoPlatform | null => {
    const lower = rawUrl.toLowerCase();
    if (lower.includes('facebook.com') || lower.includes('fb.watch') || lower.includes('fb.com')) return 'facebook';
    if (lower.includes('instagram.com') || lower.includes('instagr.am')) return 'instagram';
    if (lower.includes('tiktok.com') || lower.includes('vm.tiktok')) return 'tiktok';
    return null;
  };

  const handleVideoUrlChange = (val: string) => {
    setNewVideoUrl(val);
    const detected = detectPlatformFromUrl(val);
    if (detected) setNewVideoPlatform(detected);
  };

  const addSocialVideo = () => {
    const trimmed = newVideoUrl.trim();
    if (!trimmed) return;
    const normalizedUrl = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    setSocialVideos((prev) => {
      // Replace existing entry for same platform if already present, or append cleanly
      const filtered = prev.filter((v) => v.platform !== newVideoPlatform);
      return [
        ...filtered,
        {
          id: `vid_${Date.now()}`,
          platform: newVideoPlatform,
          url: normalizedUrl,
        },
      ];
    });
    setNewVideoUrl('');
  };

  const removeSocialVideo = (id: string) => {
    setSocialVideos((prev) => prev.filter((v) => v.id !== id));
  };

  // Box content helpers
  const toggleCatalogProductInBox = (prod: CatalogProductOption) => {
    const exists = boxContents.find((i) => i.productId === prod.id);
    if (exists) {
      setBoxContents((prev) => prev.filter((i) => i.productId !== prod.id));
      return;
    }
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
    setBoxContents((prev) => [...prev, newItem]);
  };

  const handleManualBoxImage = async (file: File) => {
    setIsUploadingExtImg(true);
    try {
      const res = await uploadToImageKit(file, '/givora/products/box-items', file.name);
      if (res?.url) setExtItemImage(res.url);
    } catch (err) {
      console.error('Box item image upload error:', err);
      alert('فشل رفع صورة المحتوى، جرب تاني');
    } finally {
      setIsUploadingExtImg(false);
    }
  };

  const addManualItemToBox = () => {
    if (!extItemName.trim()) return;
    const newItem: GiftBoxItem = {
      id: `ext-${Date.now()}`,
      source: 'external',
      name: { ar: extItemName.trim(), en: extItemName.trim() },
      imageUrl: extItemImage || undefined,
      quantity: Math.max(1, parseInt(extItemQty) || 1),
      order: boxContents.length + 1,
    };
    setBoxContents((prev) => [...prev, newItem]);
    setExtItemName('');
    setExtItemQty('1');
    setExtItemImage('');
  };

  const updateBoxItemQty = (id: string, delta: number) => {
    setBoxContents((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, quantity: Math.max(1, item.quantity + delta) } : item
      )
    );
  };

  const removeBoxItem = (id: string) => {
    setBoxContents((prev) => prev.filter((item) => item.id !== id));
  };

  // Auto-fill SEO helper
  const handleAutoFillSeo = () => {
    if (!nameAr.trim()) return;
    const activeCatName = activeMainCatObj?.name?.ar || (selectedType === 'gift_box' ? 'بوكسات الهدايا' : 'منتجات تريندي');
    setSeoTitleAr(`${nameAr.trim()} | جيفورا`);
    setSeoDescAr(
      shortDescAr.trim() ||
        `اطلب ${nameAr.trim()} من متجر جيفورا بأفضل جودة وتوصيل سريع لكل محافظات مصر.`
    );
    const autoKw = [
      nameAr.trim(),
      activeCatName,
      'جيفورا',
      'منتجات تريندي',
      'تسوق أونلاين مصر',
      'Givora',
    ];
    setSeoKeywordsInput(autoKw.join('، '));
  };

  // Background translation helper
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

  // Instant Save / Publish product (writes to Firestore immediately, translates English in background!)
  const handleSaveProduct = async (statusToSet: 'published' | 'draft') => {
    if (!nameAr.trim()) {
      setStep('basics');
      alert('من فضلك اكتب اسم المنتج الأول');
      return;
    }
    if (!basePrice.trim() || numBase <= 0) {
      setStep('basics');
      alert('من فضلك حدد سعر البيع للعميل');
      return;
    }

    setIsSaving(true);
    try {
      const effectiveSeoTitleAr = seoTitleAr.trim() || `${nameAr.trim()} | جيفورا`;
      const effectiveSeoDescAr =
        seoDescAr.trim() ||
        shortDescAr.trim() ||
        fullDescAr.trim().slice(0, 160) ||
        `اطلب ${nameAr.trim()} من جيفورا بأفضل جودة وتوصيل سريع لكل محافظات مصر.`;

      const initialNameEn = nameAr.trim();
      const initialShortDescEn = (shortDescAr || nameAr).trim();
      const initialFullDescEn = (fullDescAr || shortDescAr || nameAr).trim();
      const initialSeoTitleEn = effectiveSeoTitleAr;
      const initialSeoDescEn = effectiveSeoDescAr;

      // Collision-proof unique ID so multiple supervisors can publish products simultaneously with zero conflict
      const uniqueRand =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID().replace(/-/g, '').slice(0, 8)
          : Math.random().toString(36).slice(2, 10);
      const docId = editId || `prod_${Date.now()}_${uniqueRand}`;
      const { slug: cleanSlug, shortCode } = generateCleanProductSlug({
        nameAr: nameAr.trim(),
        nameEn: initialNameEn,
        productId: docId,
        seed: uniqueRand.slice(0, 4),
      });
      const slugAr = cleanSlug;
      const slugEn = cleanSlug;

      const badges: string[] = [];
      if (isBestSeller) badges.push('best_seller');
      if (isNewArrival) badges.push('new');
      if (discountPct > 0) badges.push('sale');

      const parsedKeywords = seoKeywordsInput
        .split(/[,،\n]+/)
        .map((k) => k.trim())
        .filter(Boolean);

      const coverUrl = uploadedMedia.find((m) => m.isCover)?.url || uploadedMedia[0]?.url || '';
      const resolvedMainCat = selectedType === 'gift_box' ? 'gift-boxes' : mainCategory;

      const productPayload: Record<string, any> = {
        id: docId,
        name: { ar: nameAr.trim(), en: initialNameEn },
        slug: { ar: slugAr, en: slugEn },
        shortCode,
        shortDescription: { ar: shortDescAr.trim(), en: initialShortDescEn },
        description: { ar: (fullDescAr || shortDescAr).trim(), en: initialFullDescEn },
        basePrice: numBase,
        discountedPrice: hasValidDiscount ? numDiscount : null,
        discountPercent: discountPct > 0 ? discountPct : null,
        costPrice: numCost > 0 ? numCost : null,
        currency: 'EGP',
        inventory: Math.max(0, parseInt(inventory) || 0),
        trackInventory: true,
        allowBackorder: false,
        status: statusToSet,
        isBestSeller,
        isNewArrival,
        isFeatured: isFeaturedHome,
        showLiveViewers,
        badges,
        productType: selectedType,
        type: selectedType,
        mainCategory: resolvedMainCat,
        categoryId: selectedSubCategory || null,
        subCategory: selectedSubCategory || null,
        subCategorySlug: selectedSubCategory || null,
        categoryIds: selectedSubCategory ? [selectedSubCategory] : [],
        images: uploadedMedia.map((m, idx) => ({
          id: m.fileId || `img_${idx}`,
          url: m.url,
          fileId: m.fileId,
          isCover: !!m.isCover,
          order: idx,
          alt: { ar: nameAr.trim(), en: initialNameEn },
        })),
        socialVideos: (() => {
          const list = [...socialVideos];
          const pendingUrl = newVideoUrl.trim();
          if (pendingUrl) {
            const normalized = /^https?:\/\//i.test(pendingUrl) ? pendingUrl : `https://${pendingUrl}`;
            const filtered = list.filter((v) => v.platform !== newVideoPlatform);
            filtered.push({ id: `vid_${Date.now()}`, platform: newVideoPlatform, url: normalized });
            return filtered;
          }
          return list;
        })(),
        seo: {
          title: { ar: effectiveSeoTitleAr, en: initialSeoTitleEn },
          description: { ar: effectiveSeoDescAr, en: initialSeoDescEn },
          keywords: parsedKeywords,
          ogImage: coverUrl || undefined,
        },
        updatedAt: new Date().toISOString(),
      };

      if (!editId) {
        productPayload.createdAt = new Date().toISOString();
        productPayload.ratings = { average: 0, count: 0 };
        productPayload.relatedProductIds = [];
      }

      if (selectedType === 'gift_box') {
        productPayload.boxContents = boxContents;
        productPayload.hasColors = false;
        productPayload.hasSizes = false;
        productPayload.hasMaterials = false;
        productPayload.hasShapes = false;
        productPayload.hasCustomOptions = false;
        productPayload.isPrintable = false;
        productPayload.isEngravable = false;
      } else {
        productPayload.boxContents = [];
        productPayload.hasColors = hasColors && colors.length > 0;
        productPayload.colors = hasColors ? colors : [];

        productPayload.hasSizes = hasSizes && sizes.length > 0;
        productPayload.sizes = hasSizes ? sizes : [];

        productPayload.hasMaterials = hasMaterials && materials.length > 0;
        productPayload.materials = hasMaterials ? materials : [];

        productPayload.hasShapes = hasShapes && shapes.length > 0;
        productPayload.shapes = hasShapes ? shapes : [];

        productPayload.hasCustomOptions = hasCustomOptions && customOptions.length > 0;
        productPayload.customOptionsLabel = customOptionsLabel.trim() || 'الإضافات والخيارات';
        productPayload.customOptions = hasCustomOptions ? customOptions : [];

        productPayload.isPrintable = isPrintable;
        productPayload.maxPhotos = isPrintable ? Math.max(1, parseInt(maxPhotos) || 1) : 0;

        productPayload.isEngravable = isEngravable;
        productPayload.engravingCharLimit = isEngravable ? Math.max(10, parseInt(engravingCharLimit) || 40) : 0;
      }

      const capturedNameAr = nameAr.trim();
      const capturedShortDescAr = shortDescAr.trim();
      const capturedFullDescAr = fullDescAr.trim();

      const writeDb = adminAuth.currentUser ? adminClientDb : db;
      const cleanPayload = stripUndefinedDeep(productPayload);
      await setDoc(doc(writeDb, COLLECTIONS.PRODUCTS, docId), cleanPayload, { merge: true });
      invalidateCache('admin_products_list');
      fetch('/api/admin/products/revalidate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: docId, slugAr, slugEn }),
      }).catch(() => {});

      // Auto-broadcast luxury Web Push notification to all app subscribers (non-blocking!)
      if (productPayload.status === 'published') {
        const pBase = Number(productPayload.basePrice) || 0;
        const pDisc = Number(productPayload.discountedPrice) || 0;
        const hasDiscount = pDisc > 0 && pDisc < pBase;
        const activePrice = hasDiscount ? pDisc : pBase;
        const calcDiscountPct = hasDiscount ? Math.round(((pBase - pDisc) / pBase) * 100) : 0;
        const targetUrl = `/ar/products/${encodeURIComponent(slugAr || docId)}`;

        if (!editId) {
          getAdminAuthHeaders({ 'Content-Type': 'application/json' })
            .then((headers) =>
              fetch('/api/push/send', {
                method: 'POST',
                headers,
                body: JSON.stringify({
                  type: hasDiscount ? 'discount' : 'new_product',
                  target: 'customers',
                  title: hasDiscount
                    ? `وصل حديثاً بخصم ${calcDiscountPct}% — ${capturedNameAr}`
                    : `وصل حديثاً في GIVORA — ${capturedNameAr}`,
                  body: hasDiscount
                    ? `الآن بسعر ${pDisc} ج.م بدلاً من ${pBase} ج.م • اطلبه الآن قبل نفاد الكمية!`
                    : `${capturedShortDescAr ? `${capturedShortDescAr.slice(0, 85)} • ` : ''}بسعر ${activePrice} ج.م — اكتشفه الآن في جيفورا!`,
                  image: coverUrl || '',
                  url: targetUrl,
                }),
              })
            )
            .catch(() => {});
        } else if (hasDiscount) {
          getAdminAuthHeaders({ 'Content-Type': 'application/json' })
            .then((headers) =>
              fetch('/api/push/send', {
                method: 'POST',
                headers,
                body: JSON.stringify({
                  type: 'discount',
                  target: 'customers',
                  title: `خصم خاص ${calcDiscountPct}% في GIVORA — ${capturedNameAr}`,
                  body: `احصل عليه الآن بسعر ${pDisc} ج.م بدلاً من ${pBase} ج.م لفترة محدودة!`,
                  image: coverUrl || '',
                  url: targetUrl,
                }),
              })
            )
            .catch(() => {});
        }
      }

      setSavedProductId(docId);
      setSavedProductSlug(slugAr || docId);
      setSavedProductName(capturedNameAr);

      // When creating a new product, automatically reset form to Step 1 with empty fields ready for the next product
      if (!editId) {
        resetFormForNextProduct();
      }
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }

      // Fire non-blocking background English translation so publishing feels instant!
      void (async () => {
        try {
          const [nameEn, shortDescEn, fullDescEn, seoTitleEn, seoDescEn] = await Promise.all([
            translateToEnglish(capturedNameAr),
            translateToEnglish(capturedShortDescAr || capturedNameAr),
            translateToEnglish(capturedFullDescAr || capturedShortDescAr || capturedNameAr),
            translateToEnglish(effectiveSeoTitleAr),
            translateToEnglish(effectiveSeoDescAr),
          ]);
          const translatedSlugEn =
            (nameEn || '')
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/(^-|-$)/g, '') || slugEn;
          const cleanTranslationPatch = stripUndefinedDeep({
            name: { ar: capturedNameAr, en: nameEn || initialNameEn },
            slug: { ar: slugAr, en: translatedSlugEn },
            shortDescription: { ar: capturedShortDescAr, en: shortDescEn || initialShortDescEn },
            description: {
              ar: (capturedFullDescAr || capturedShortDescAr).trim(),
              en: fullDescEn || initialFullDescEn,
            },
            seo: {
              title: { ar: effectiveSeoTitleAr, en: seoTitleEn || initialSeoTitleEn },
              description: { ar: effectiveSeoDescAr, en: seoDescEn || initialSeoDescEn },
              keywords: parsedKeywords,
              ...(coverUrl ? { ogImage: coverUrl } : {}),
            },
          });
          await setDoc(doc(writeDb, COLLECTIONS.PRODUCTS, docId), cleanTranslationPatch, { merge: true });
        } catch {
          // Non-critical background enhancement
        }
      })();
    } catch (err) {
      console.error('Failed to save product:', err);
      alert('حصل خطأ أثناء حفظ المنتج، برجاء المحاولة مرة أخرى');
    } finally {
      setIsSaving(false);
    }
  };

  const steps: { id: StepKey; num: number; label: string; icon: any }[] = [
    { id: 'basics', num: 1, label: 'البيانات والسعر', icon: Tag },
    { id: 'images', num: 2, label: 'الصور والفيديوهات', icon: ImageIcon },
    {
      id: 'details',
      num: 3,
      label: selectedType === 'gift_box' ? 'محتويات البوكس' : 'الخيارات والتخصيص',
      icon: selectedType === 'gift_box' ? Layers : SlidersHorizontal,
    },
    { id: 'seo', num: 4, label: 'SEO ومحركات البحث', icon: Globe },
  ];

  const currentStepIdx = steps.findIndex((s) => s.id === step);
  const previewCover = uploadedMedia.find((m) => m.isCover)?.url || uploadedMedia[0]?.url || '';
  const previewSeoTitle = seoTitleAr.trim() || (nameAr.trim() ? `${nameAr.trim()} | جيفورا` : 'اسم المنتج | جيفورا');
  const previewSeoDesc =
    seoDescAr.trim() ||
    shortDescAr.trim() ||
    'وصف مختصر للمنتج يظهر في نتائج بحث جوجل وعند مشاركة رابط المنتج على واتساب وفيسبوك.';

  if (isLoadingEdit) {
    return (
      <div className="max-w-4xl mx-auto py-24 flex flex-col items-center justify-center gap-3 text-[var(--text-secondary)]">
        <Loader2 className="h-7 w-7 animate-spin text-[var(--text-main)]" />
        <p className="text-sm font-bold">جاري تحميل بيانات المنتج...</p>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-20">
      {/* Top Action Header */}
      <div className="sticky top-0 z-20 bg-[var(--bg-main)]/95 backdrop-blur-md py-4 border-b border-[var(--border-color)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)] font-semibold mb-1">
            <Link href={`/${locale}/admin/products`} className="hover:text-[var(--text-main)]">
              المنتجات
            </Link>
            <span>/</span>
            <span className="text-[var(--text-main)] font-bold">
              {editId ? 'تعديل منتج' : 'إضافة منتج جديد'}
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-[var(--text-main)]">
            {editId ? `تعديل: ${nameAr || 'منتج'}` : 'إضافة منتج جديد'}
          </h1>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
          <Button
            type="button"
            variant="outline"
            size="md"
            isLoading={isSaving}
            onClick={() => handleSaveProduct('draft')}
            className="w-full sm:w-auto"
          >
            حفظ مسودة
          </Button>
          <Button
            type="button"
            variant="primary"
            size="md"
            isLoading={isSaving}
            onClick={() => handleSaveProduct('published')}
            className="font-extrabold px-4 sm:px-5 w-full sm:w-auto"
          >
            {editId ? 'حفظ التعديلات' : 'نشر المنتج الآن'}
          </Button>
        </div>
      </div>

      {/* Saved Success Banner */}
      {savedProductId && (
        <div className="p-5 rounded-md bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-emerald-600 text-white flex items-center justify-center flex-shrink-0">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-emerald-900 dark:text-emerald-200">
                {editId
                  ? 'تم حفظ التعديلات بنجاح!'
                  : `تم نشر المنتج «${savedProductName || 'الجديد'}» بنجاح في المتجر!`}
              </h3>
              <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-0.5">
                {editId
                  ? 'المنتج اتحدّث دلوقتي بكامل بياناته في المتجر.'
                  : 'تم تفريغ الخانات والرجوع لأول خطوة تلقائياً — تقدر تضيف منتج جديد دلوقتي فوراً.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link href={`/${locale}/products/${savedProductSlug || savedProductId}`} target="_blank">
              <Button variant="outline" size="sm" leftIcon={<Eye className="h-3.5 w-3.5" />}>
                معاينة المنتج
              </Button>
            </Link>
            <Link href={`/${locale}/admin/products`}>
              <Button variant="primary" size="sm">
                كل المنتجات
              </Button>
            </Link>
          </div>
        </div>
      )}

      {/* Product Type Switcher */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => handleSelectType('gift_box')}
          className={cn(
            'p-4 sm:p-5 rounded-md border-2 text-start transition-all cursor-pointer flex items-center gap-3.5',
            selectedType === 'gift_box'
              ? 'border-[var(--text-main)] bg-[var(--text-main)] text-[var(--bg-main)] shadow-sm'
              : 'border-[var(--border-color)] bg-[var(--card-bg)] text-[var(--text-secondary)] hover:border-[var(--text-main)]/40'
          )}
        >
          <div
            className={cn(
              'w-11 h-11 rounded-md flex items-center justify-center flex-shrink-0',
              selectedType === 'gift_box'
                ? 'bg-[var(--bg-main)]/15 text-[var(--bg-main)]'
                : 'bg-[var(--bg-secondary)] text-[var(--text-main)]'
            )}
          >
            <Gift className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm sm:text-base font-black">بوكس هدايا</p>
            <p className="text-xs opacity-75 mt-0.5">بوكس بمحتويات من الموقع أو يدوياً</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleSelectType('standard')}
          className={cn(
            'p-4 sm:p-5 rounded-md border-2 text-start transition-all cursor-pointer flex items-center gap-3.5',
            selectedType === 'standard'
              ? 'border-[var(--text-main)] bg-[var(--text-main)] text-[var(--bg-main)] shadow-sm'
              : 'border-[var(--border-color)] bg-[var(--card-bg)] text-[var(--text-secondary)] hover:border-[var(--text-main)]/40'
          )}
        >
          <div
            className={cn(
              'w-11 h-11 rounded-md flex items-center justify-center flex-shrink-0',
              selectedType === 'standard'
                ? 'bg-[var(--bg-main)]/15 text-[var(--bg-main)]'
                : 'bg-[var(--bg-secondary)] text-[var(--text-main)]'
            )}
          >
            <Package className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm sm:text-base font-black">منتج عادي</p>
            <p className="text-xs opacity-75 mt-0.5">بألوان، مقاسات، خامات، أو طباعة وحفر</p>
          </div>
        </button>
      </div>

      {/* 4 Clean Stepper Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-[var(--card-bg)] p-2 rounded-md border border-[var(--border-color)]">
        {steps.map((s) => {
          const Icon = s.icon;
          const isActive = step === s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setStep(s.id)}
              className={cn(
                'flex items-center justify-center gap-2 px-3 py-2.5 rounded-sm text-xs sm:text-sm font-extrabold transition-all cursor-pointer',
                isActive
                  ? 'bg-[var(--text-main)] text-[var(--bg-main)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-main)] hover:bg-[var(--bg-secondary)]'
              )}
            >
              <span
                className={cn(
                  'w-5 h-5 rounded-full text-[11px] font-black flex items-center justify-center flex-shrink-0',
                  isActive
                    ? 'bg-[var(--bg-main)] text-[var(--text-main)]'
                    : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)]'
                )}
              >
                {s.num}
              </span>
              <Icon className="h-3.5 w-3.5 hidden sm:block flex-shrink-0" />
              <span className="truncate">{s.label}</span>
            </button>
          );
        })}
      </div>

      {/* ============================================================
          STEP 1: BASICS & PRICING
         ============================================================ */}
      {step === 'basics' && (
        <div className="space-y-6">
          {/* Name & Description */}
          <div className="p-5 sm:p-6 rounded-md bg-[var(--card-bg)] border border-[var(--border-color)] space-y-4">
            <h2 className="text-base font-black text-[var(--text-main)]">
              {selectedType === 'gift_box' ? 'بيانات البوكس الأساسية' : 'بيانات المنتج الأساسية'}
            </h2>

            <Input
              label={selectedType === 'gift_box' ? 'اسم البوكس *' : 'اسم المنتج *'}
              placeholder={
                selectedType === 'gift_box'
                  ? 'مثال: بوكس الورد الفاخر للمناسبات'
                  : 'اكتب اسم المنتج هنا...'
              }
              value={nameAr}
              onChange={(e) => setNameAr(e.target.value)}
              required
            />

            <Textarea
              label="وصف بسيط وواضح"
              placeholder="اكتب وصف مختصر وجذاب يظهر للعميل..."
              value={shortDescAr}
              onChange={(e) => setShortDescAr(e.target.value)}
              rows={3}
            />

            <Textarea
              label="تفاصيل إضافية (اختياري)"
              placeholder="معلومات إضافية عن الخامة، المقاسات، أو التغليف..."
              value={fullDescAr}
              onChange={(e) => setFullDescAr(e.target.value)}
              rows={3}
            />

            {/* Category & Subcategory Selection */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--border-color)]">
              {selectedType === 'standard' && (
                <div>
                  <label className="text-sm font-bold text-[var(--text-main)] block mb-1.5">
                    القسم الرئيسي
                  </label>
                  <select
                    value={mainCategory}
                    onChange={(e) => {
                      setMainCategory(e.target.value);
                      setSelectedSubCategory('');
                    }}
                    className="w-full h-11 px-3 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] text-sm font-semibold text-[var(--text-main)] focus:outline-none focus:border-[var(--text-main)]"
                  >
                    {availableMainCats
                      .filter((c) => c.slug !== 'gift-boxes')
                      .map((cat) => (
                        <option key={cat.id} value={cat.slug}>
                          {cat.name?.ar || cat.slug}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div className={selectedType === 'gift_box' ? 'sm:col-span-2' : ''}>
                <label className="text-sm font-bold text-[var(--text-main)] block mb-1.5">
                  {selectedType === 'gift_box' ? 'القسم الفرعي للبوكس (من أقسام البوكسات)' : 'القسم الفرعي'}
                </label>
                <select
                  value={selectedSubCategory}
                  onChange={(e) => setSelectedSubCategory(e.target.value)}
                  className="w-full h-11 px-3 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] text-sm font-semibold text-[var(--text-main)] focus:outline-none focus:border-[var(--text-main)]"
                >
                  <option value="">بدون قسم فرعي محدد (عام)</option>
                  {activeSubcategories.map((sub) => (
                    <option key={sub.id} value={sub.slug}>
                      {sub.name?.ar || sub.slug}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Pricing & Profit Calculator */}
          <div className="p-5 sm:p-6 rounded-md bg-[var(--card-bg)] border border-[var(--border-color)] space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-[var(--text-main)]">التسعير وحساب الربح</h2>
              {discountPct > 0 && (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-xs bg-red-600 text-white text-xs font-black tracking-wide">
                  SALE -{discountPct}%
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input
                label="سعر التكلفة (ج.م)"
                type="number"
                min="0"
                placeholder="مثال: 250"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                hint="داخلي لحساب صافي الربح فقط — لا يظهر للعميل"
              />
              <Input
                label="سعر البيع للعميل (ج.م) *"
                type="number"
                min="0"
                placeholder="مثال: 450"
                value={basePrice}
                onChange={(e) => setBasePrice(e.target.value)}
                hint="السعر الأصلي للمنتج"
                required
              />
              <Input
                label="السعر بعد الخصم (اختياري)"
                type="number"
                min="0"
                placeholder="مثال: 360"
                value={discountedPrice}
                onChange={(e) => setDiscountedPrice(e.target.value)}
                hint="لو كتبته هيظهر بادچ SALE بالنسبة المئوية تلقائي"
              />
            </div>

            {/* Live Financial Summary */}
            {(finalSalePrice > 0 || numCost > 0) && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-[var(--border-color)]">
                <div className="p-3.5 rounded-sm bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                  <span className="text-[11px] font-bold text-[var(--text-secondary)] block">
                    السعر النهائي للعميل
                  </span>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="text-lg font-black text-[var(--text-main)]">
                      {formatPrice(finalSalePrice, 'EGP', locale)}
                    </span>
                    {hasValidDiscount && (
                      <span className="text-xs text-[var(--text-secondary)] line-through">
                        {formatPrice(numBase, 'EGP', locale)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-3.5 rounded-sm bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900">
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                    <TrendingUp className="h-3.5 w-3.5" />
                    <span>صافي الربح للقطعة</span>
                  </span>
                  <span className="text-lg font-black text-emerald-700 dark:text-emerald-300 block mt-1">
                    {numCost > 0 ? `${formatPrice(profitAmount, 'EGP', locale)} (${profitMargin}%)` : 'أدخل سعر التكلفة'}
                  </span>
                </div>

                <div className="p-3.5 rounded-sm bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                  <label className="text-[11px] font-bold text-[var(--text-secondary)] block mb-1">
                    الكمية المتوفرة (المخزون)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={inventory}
                    onChange={(e) => setInventory(e.target.value)}
                    className="w-full h-8 px-2.5 rounded-xs border border-[var(--border-color)] bg-[var(--card-bg)] text-sm font-bold text-[var(--text-main)]"
                  />
                </div>
              </div>
            )}

            {/* Quick Marketing Badges */}
            <div className="flex flex-wrap gap-3 pt-2">
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-sm border border-[var(--border-color)] bg-[var(--bg-secondary)]/50 text-xs font-bold text-[var(--text-main)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isNewArrival}
                  onChange={(e) => setIsNewArrival(e.target.checked)}
                  className="accent-black dark:accent-white"
                />
                <span>شارة "جديد"</span>
              </label>
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-sm border border-[var(--border-color)] bg-[var(--bg-secondary)]/50 text-xs font-bold text-[var(--text-main)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isBestSeller}
                  onChange={(e) => setIsBestSeller(e.target.checked)}
                  className="accent-black dark:accent-white"
                />
                <span>شارة "الأكثر طلباً"</span>
              </label>
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-sm border border-[var(--border-color)] bg-[var(--bg-secondary)]/50 text-xs font-bold text-[var(--text-main)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isFeaturedHome}
                  onChange={(e) => setIsFeaturedHome(e.target.checked)}
                  className="accent-black dark:accent-white"
                />
                <span>مميز بالصفحة الرئيسية</span>
              </label>
              <label
                className={cn(
                  'inline-flex items-center gap-2 px-3 py-2 rounded-sm border text-xs font-bold cursor-pointer transition-colors',
                  showLiveViewers
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                    : 'border-[var(--border-color)] bg-[var(--bg-secondary)]/50 text-[var(--text-secondary)]'
                )}
              >
                <input
                  type="checkbox"
                  checked={showLiveViewers}
                  onChange={(e) => setShowLiveViewers(e.target.checked)}
                  className="accent-emerald-600"
                />
                <Eye className="h-3.5 w-3.5" />
                <span>عداد "يشاهد هذا المنتج حالياً"</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              type="button"
              onClick={() => setStep('images')}
              rightIcon={<ChevronLeft className="h-4 w-4" />}
            >
              التالي: صور المنتج
            </Button>
          </div>
        </div>
      )}

      {/* ============================================================
          STEP 2: IMAGES
         ============================================================ */}
      {step === 'images' && (
        <div className="space-y-6">
          <div className="p-5 sm:p-6 rounded-md bg-[var(--card-bg)] border border-[var(--border-color)] space-y-5">
            <div>
              <h2 className="text-base font-black text-[var(--text-main)]">
                {selectedType === 'gift_box' ? 'صور البوكس' : 'صور المنتج'}
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                ارفع صور واضحة للمنتج — أول صورة بتكون صورة الغلاف تلقائي (وصورة مشاركة اللينك)، وتقدر تغير الغلاف في أي وقت.
              </p>
            </div>

            <ImageKitUploader
              onUploadSuccess={handleMediaUpload}
              folder="/givora/products"
              accept="image/*"
              multiple
              maxDimension={1400}
              hint="اختر صورة أو عدة صور دفعة واحدة — ضغط تلقائي سريع ورفع مباشر على ImageKit"
            />

            {uploadedMedia.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 pt-2">
                {uploadedMedia.map((media, idx) => (
                  <div
                    key={media.fileId || idx}
                    className={cn(
                      'relative group aspect-square rounded-sm overflow-hidden border-2 bg-[var(--bg-secondary)]',
                      media.isCover ? 'border-[var(--text-main)]' : 'border-[var(--border-color)]'
                    )}
                  >
                    <Image src={media.url} alt={media.name} fill className="object-cover" />

                    {media.isCover && (
                      <span className="absolute top-2 start-2 bg-black text-white text-[10px] font-black px-2 py-0.5 rounded-xs">
                        الغلاف
                      </span>
                    )}

                    <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/80 to-transparent flex items-center justify-between gap-1">
                      {!media.isCover ? (
                        <button
                          type="button"
                          onClick={() => setCoverImage(idx)}
                          className="px-2 py-1 bg-white text-black text-[10px] font-extrabold rounded-xs cursor-pointer"
                        >
                          تعيين غلاف
                        </button>
                      ) : (
                        <span />
                      )}
                      <button
                        type="button"
                        onClick={() => removeMedia(idx)}
                        className="p-1.5 bg-red-600 text-white rounded-xs hover:bg-red-700 cursor-pointer"
                        aria-label="حذف الصورة"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Social Media Videos ("شوف المنتج على الطبيعة") */}
          <div className="p-5 sm:p-6 rounded-md bg-[var(--card-bg)] border border-[var(--border-color)] space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-black text-[var(--text-main)] flex items-center gap-2">
                  <Video className="h-4 w-4" />
                  <span>شوف المنتج على الطبيعة (روابط فيديوهات السوشيال ميديا)</span>
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-1">
                  اختار المنصة (فيسبوك، انستجرام، أو تيك توك) وحط لينك الفيديو — الأيقونة هتظهر للعميل في صفحة المنتج تحت "شوف المنتج على الطبيعة" للمنصات اللي تضيف لها رابط فقط.
                </p>
              </div>
              {socialVideos.length > 0 && (
                <span className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-main)] flex-shrink-0">
                  {socialVideos.length} فيديو
                </span>
              )}
            </div>

            {/* Platform Selector Pills */}
            <div className="grid grid-cols-3 gap-2.5">
              {(
                [
                  {
                    id: 'facebook' as SocialVideoPlatform,
                    label: 'فيسبوك',
                    activeClass: 'border-[#1877F2] bg-[#1877F2]/10 text-[#1877F2]',
                    icon: (
                      <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current shrink-0" aria-hidden="true">
                        <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                      </svg>
                    ),
                  },
                  {
                    id: 'instagram' as SocialVideoPlatform,
                    label: 'انستجرام',
                    activeClass: 'border-pink-600 bg-pink-500/10 text-pink-600 dark:text-pink-400',
                    icon: (
                      <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current shrink-0" aria-hidden="true">
                        <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
                      </svg>
                    ),
                  },
                  {
                    id: 'tiktok' as SocialVideoPlatform,
                    label: 'تيك توك',
                    activeClass: 'border-neutral-900 dark:border-white bg-neutral-900/10 dark:bg-white/10 text-neutral-900 dark:text-white',
                    icon: (
                      <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current shrink-0" aria-hidden="true">
                        <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.24 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" />
                      </svg>
                    ),
                  },
                ]
              ).map((plat) => {
                const isSelected = newVideoPlatform === plat.id;
                const alreadyHas = socialVideos.some((v) => v.platform === plat.id);
                return (
                  <button
                    key={plat.id}
                    type="button"
                    onClick={() => setNewVideoPlatform(plat.id)}
                    className={cn(
                      'flex items-center justify-center gap-2 py-2.5 px-3 rounded-sm border-2 text-xs sm:text-sm font-extrabold transition-all cursor-pointer',
                      isSelected
                        ? plat.activeClass
                        : 'border-[var(--border-color)] bg-[var(--bg-secondary)]/40 text-[var(--text-secondary)] hover:border-[var(--text-main)]/40'
                    )}
                  >
                    {plat.icon}
                    <span>{plat.label}</span>
                    {alreadyHas && <Check className="h-3.5 w-3.5 text-emerald-600" />}
                  </button>
                );
              })}
            </div>

            {/* Video URL Input + Add Button */}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="flex-1">
                <Input
                  placeholder={
                    newVideoPlatform === 'facebook'
                      ? 'https://www.facebook.com/reel/...'
                      : newVideoPlatform === 'instagram'
                      ? 'https://www.instagram.com/reel/...'
                      : 'https://www.tiktok.com/@givora/video/...'
                  }
                  value={newVideoUrl}
                  onChange={(e) => handleVideoUrlChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addSocialVideo();
                    }
                  }}
                  dir="ltr"
                />
              </div>
              <Button
                type="button"
                variant="primary"
                size="md"
                className="h-11 px-5 flex-shrink-0"
                onClick={addSocialVideo}
                disabled={!newVideoUrl.trim()}
                leftIcon={<Plus className="h-4 w-4" />}
              >
                إضافة الفيديو
              </Button>
            </div>

            {/* Added Social Videos List */}
            {socialVideos.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-[var(--border-color)]">
                {socialVideos.map((vid) => {
                  const meta =
                    vid.platform === 'facebook'
                      ? { name: 'فيسبوك', color: 'text-[#1877F2] bg-[#1877F2]/10 border-[#1877F2]/30' }
                      : vid.platform === 'instagram'
                      ? { name: 'انستجرام', color: 'text-pink-600 dark:text-pink-400 bg-pink-500/10 border-pink-500/30' }
                      : { name: 'تيك توك', color: 'text-neutral-900 dark:text-white bg-neutral-500/10 border-neutral-400/40' };
                  return (
                    <div
                      key={vid.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-sm border border-[var(--border-color)] bg-[var(--bg-secondary)]/40"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className={cn('px-2.5 py-1 rounded-xs border text-xs font-extrabold flex-shrink-0', meta.color)}>
                          {meta.name}
                        </span>
                        <a
                          href={vid.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-main)] truncate inline-flex items-center gap-1"
                          dir="ltr"
                        >
                          <span className="truncate">{vid.url}</span>
                          <ExternalLink className="h-3 w-3 flex-shrink-0" />
                        </a>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeSocialVideo(vid.id)}
                        className="p-1.5 text-[var(--text-secondary)] hover:text-red-500 transition-colors cursor-pointer flex-shrink-0"
                        aria-label="حذف الفيديو"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between">
            <Button
              type="button"
              variant="outline"
              onClick={() => setStep('basics')}
              leftIcon={<ChevronRight className="h-4 w-4" />}
            >
              السابق
            </Button>
            <Button
              type="button"
              onClick={() => setStep('details')}
              rightIcon={<ChevronLeft className="h-4 w-4" />}
            >
              التالي: {selectedType === 'gift_box' ? 'محتويات البوكس' : 'الخيارات والتخصيص'}
            </Button>
          </div>
        </div>
      )}

      {/* ============================================================
          STEP 3: GIFT BOX CONTENTS OR STANDARD VARIANTS
         ============================================================ */}
      {step === 'details' && selectedType === 'gift_box' && (
        <div className="space-y-6">
          <div className="p-5 sm:p-6 rounded-md bg-[var(--card-bg)] border border-[var(--border-color)] space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-black text-[var(--text-main)]">محتويات البوكس</h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  اختار المحتويات من منتجات الموقع المقسمة بالأقسام، أو أضف محتويات يدوياً بصورتها.
                </p>
              </div>
              <span className="text-xs font-extrabold px-3 py-1 rounded-full bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-main)] self-start sm:self-auto">
                {boxContents.length} عنصر داخل البوكس
              </span>
            </div>

            {/* Source Mode Switch */}
            <div className="grid grid-cols-2 gap-2 p-1 rounded-sm bg-[var(--bg-secondary)] border border-[var(--border-color)]">
              <button
                type="button"
                onClick={() => setBoxSourceTab('catalog')}
                className={cn(
                  'py-2.5 px-3 rounded-xs text-xs sm:text-sm font-extrabold transition-all cursor-pointer flex items-center justify-center gap-2',
                  boxSourceTab === 'catalog'
                    ? 'bg-[var(--card-bg)] text-[var(--text-main)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-main)]'
                )}
              >
                <Package className="h-4 w-4" />
                <span>اختيار من منتجات الموقع</span>
              </button>
              <button
                type="button"
                onClick={() => setBoxSourceTab('manual')}
                className={cn(
                  'py-2.5 px-3 rounded-xs text-xs sm:text-sm font-extrabold transition-all cursor-pointer flex items-center justify-center gap-2',
                  boxSourceTab === 'manual'
                    ? 'bg-[var(--card-bg)] text-[var(--text-main)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-main)]'
                )}
              >
                <Plus className="h-4 w-4" />
                <span>إضافة محتوى يدوي (خارج الموقع)</span>
              </button>
            </div>

            {/* TAB A: Pick from Site Catalog (Grouped by Category) */}
            {boxSourceTab === 'catalog' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="flex-1">
                    <Input
                      placeholder="ابحث باسم المنتج في الموقع..."
                      value={catalogSearch}
                      onChange={(e) => setCatalogSearch(e.target.value)}
                      leftElement={<Search className="h-4 w-4" />}
                    />
                  </div>
                  <select
                    value={catalogCatFilter}
                    onChange={(e) => setCatalogCatFilter(e.target.value)}
                    className="h-11 px-3 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] text-xs font-bold text-[var(--text-main)]"
                  >
                    <option value="all">كل الأقسام ({catalogOptions.length})</option>
                    {availableMainCats.map((cat) => (
                      <option key={cat.id} value={cat.slug}>
                        {cat.name?.ar || cat.slug}
                      </option>
                    ))}
                  </select>
                </div>

                {groupedCatalogProducts.length === 0 ? (
                  <div className="p-8 text-center rounded-sm border border-dashed border-[var(--border-color)] text-xs text-[var(--text-secondary)]">
                    مفيش منتجات مطابقة للبحث حالياً — تقدر تضيف محتوى يدوي من التبويب التاني.
                  </div>
                ) : (
                  <div className="space-y-4 max-h-[380px] overflow-y-auto pe-1">
                    {groupedCatalogProducts.map(([catKey, group]) => (
                      <div key={catKey} className="space-y-2">
                        <div className="flex items-center justify-between px-2 py-1 bg-[var(--bg-secondary)] rounded-xs">
                          <span className="text-xs font-black text-[var(--text-main)]">
                            {group.catLabel}
                          </span>
                          <span className="text-[11px] font-bold text-[var(--text-secondary)]">
                            {group.items.length} منتج
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {group.items.map((prod) => {
                            const isAdded = boxContents.some((i) => i.productId === prod.id);
                            return (
                              <button
                                key={prod.id}
                                type="button"
                                onClick={() => toggleCatalogProductInBox(prod)}
                                className={cn(
                                  'flex items-center gap-3 p-2.5 rounded-sm border text-start transition-all cursor-pointer',
                                  isAdded
                                    ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/20'
                                    : 'border-[var(--border-color)] bg-[var(--card-bg)] hover:border-[var(--text-main)]/40'
                                )}
                              >
                                <div className="relative w-11 h-11 rounded-xs overflow-hidden bg-[var(--bg-secondary)] border border-[var(--border-color)] flex-shrink-0">
                                  {prod.image ? (
                                    <Image src={prod.image} alt={prod.nameAr} fill className="object-cover" />
                                  ) : (
                                    <div className="w-full h-full flex items-center justify-center text-[var(--text-secondary)]">
                                      <Package className="h-4 w-4" />
                                    </div>
                                  )}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs font-extrabold text-[var(--text-main)] truncate">
                                    {prod.nameAr}
                                  </p>
                                  <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                                    {formatPrice(prod.price, 'EGP', locale)}
                                  </p>
                                </div>
                                <div
                                  className={cn(
                                    'w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0',
                                    isAdded
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-[var(--bg-secondary)] text-[var(--text-main)]'
                                  )}
                                >
                                  {isAdded ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB B: Add Manual External Item */}
            {boxSourceTab === 'manual' && (
              <div className="p-4 rounded-sm border border-[var(--border-color)] bg-[var(--bg-secondary)]/40 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                  <div className="sm:col-span-6">
                    <Input
                      label="اسم المحتوى *"
                      placeholder="مثال: بوكيه ورد طبيعي، شوكولاتة بلجيكي، كارت إهداء..."
                      value={extItemName}
                      onChange={(e) => setExtItemName(e.target.value)}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Input
                      label="الكمية"
                      type="number"
                      min="1"
                      value={extItemQty}
                      onChange={(e) => setExtItemQty(e.target.value)}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-sm font-medium text-[var(--text-main)] block mb-1.5">
                      صورة المحتوى
                    </label>
                    <label className="h-11 px-2 rounded-sm border border-dashed border-[var(--border-color)] bg-[var(--card-bg)] hover:border-[var(--text-main)] transition-colors flex items-center justify-center gap-1.5 cursor-pointer text-xs font-bold text-[var(--text-secondary)]">
                      {isUploadingExtImg ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : extItemImage ? (
                        <div className="flex items-center gap-1.5">
                          <div className="relative w-7 h-7 rounded-xs overflow-hidden">
                            <Image src={extItemImage} alt="" fill className="object-cover" />
                          </div>
                          <span className="text-emerald-600">تم</span>
                        </div>
                      ) : (
                        <>
                          <Upload className="h-3.5 w-3.5" />
                          <span>رفع</span>
                        </>
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={isUploadingExtImg}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleManualBoxImage(f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                  <div className="sm:col-span-2">
                    <Button
                      type="button"
                      fullWidth
                      size="md"
                      className="h-11"
                      onClick={addManualItemToBox}
                      disabled={!extItemName.trim() || isUploadingExtImg}
                      leftIcon={<Plus className="h-4 w-4" />}
                    >
                      إضافة
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* Selected Box Contents Summary List */}
            {boxContents.length > 0 && (
              <div className="pt-4 border-t border-[var(--border-color)] space-y-2.5">
                <h3 className="text-xs font-black uppercase tracking-wider text-[var(--text-secondary)]">
                  المحتويات المضافة داخل البوكس ({boxContents.length})
                </h3>
                <div className="space-y-2">
                  {boxContents.map((item, idx) => {
                    const itemName = typeof item.name === 'object' ? item.name.ar : item.name;
                    return (
                      <div
                        key={item.id}
                        className="flex items-center gap-3 p-3 rounded-sm border border-[var(--border-color)] bg-[var(--bg-secondary)]/30"
                      >
                        <span className="text-xs font-black text-[var(--text-secondary)] w-5 text-center">
                          {idx + 1}.
                        </span>
                        <div className="relative w-11 h-11 rounded-xs overflow-hidden border border-[var(--border-color)] bg-[var(--card-bg)] flex-shrink-0">
                          {item.imageUrl ? (
                            <Image src={item.imageUrl} alt={itemName} fill className="object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[var(--text-secondary)]">
                              <Gift className="h-4 w-4" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs sm:text-sm font-extrabold text-[var(--text-main)] truncate">
                            {itemName}
                          </p>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-xs bg-[var(--card-bg)] border border-[var(--border-color)] text-[var(--text-secondary)] inline-block mt-1">
                            {item.source === 'catalog' ? 'من منتجات الموقع' : 'محتوى يدوي'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => updateBoxItemQty(item.id, -1)}
                            className="w-7 h-7 rounded-xs border border-[var(--border-color)] bg-[var(--card-bg)] text-sm font-bold cursor-pointer"
                          >
                            −
                          </button>
                          <span className="w-6 text-center text-xs font-black text-[var(--text-main)]">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateBoxItemQty(item.id, 1)}
                            className="w-7 h-7 rounded-xs border border-[var(--border-color)] bg-[var(--card-bg)] text-sm font-bold cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeBoxItem(item.id)}
                          className="p-1.5 text-[var(--text-secondary)] hover:text-red-500 transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between">
            <Button
              type="button"
              variant="outline"
              onClick={() => setStep('images')}
              leftIcon={<ChevronRight className="h-4 w-4" />}
            >
              السابق
            </Button>
            <Button
              type="button"
              onClick={() => setStep('seo')}
              rightIcon={<ChevronLeft className="h-4 w-4" />}
            >
              التالي: SEO ومحركات البحث
            </Button>
          </div>
        </div>
      )}

      {step === 'details' && selectedType === 'standard' && (
        <div className="space-y-6">
          {/* Variant Category Toggles */}
          <div className="p-5 sm:p-6 rounded-md bg-[var(--card-bg)] border border-[var(--border-color)] space-y-5">
            <div>
              <h2 className="text-base font-black text-[var(--text-main)]">
                هل للمنتج ألوان أو مقاسات أو خامات أو أشكال؟
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                فعّل الفئات اللي موجودة في المنتج ده فقط — لو ضفت خيار واحد بيتحدد تلقائياً ومش بيطلب من العميل يختار، ولو أكتر من خيار لازم يختار قبل الإضافة للسلة.
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5">
              {[
                { key: 'colors', label: 'ألوان', icon: Palette, active: hasColors, toggle: () => setHasColors(!hasColors), count: colors.length },
                { key: 'sizes', label: 'مقاسات / أحجام', icon: Ruler, active: hasSizes, toggle: () => setHasSizes(!hasSizes), count: sizes.length },
                { key: 'materials', label: 'خامات', icon: Gem, active: hasMaterials, toggle: () => setHasMaterials(!hasMaterials), count: materials.length },
                { key: 'shapes', label: 'أشكال / موديلات', icon: Shapes, active: hasShapes, toggle: () => setHasShapes(!hasShapes), count: shapes.length },
                { key: 'custom', label: 'خيارات أخرى', icon: Package, active: hasCustomOptions, toggle: () => setHasCustomOptions(!hasCustomOptions), count: customOptions.length },
              ].map((cat) => {
                const Icon = cat.icon;
                return (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={cat.toggle}
                    className={cn(
                      'inline-flex items-center gap-2 px-4 py-2.5 rounded-md border-2 text-xs sm:text-sm font-extrabold transition-all cursor-pointer',
                      cat.active
                        ? 'border-[var(--text-main)] bg-[var(--text-main)] text-[var(--bg-main)]'
                        : 'border-[var(--border-color)] bg-[var(--bg-secondary)]/40 text-[var(--text-secondary)] hover:border-[var(--text-main)]/50'
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{cat.label}</span>
                    {cat.count > 0 && (
                      <span
                        className={cn(
                          'text-[10px] px-1.5 py-0.5 rounded-full font-black',
                          cat.active
                            ? 'bg-[var(--bg-main)] text-[var(--text-main)]'
                            : 'bg-[var(--card-bg)] text-[var(--text-main)]'
                        )}
                      >
                        {cat.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Active Variant Group Editors */}
            <div className="space-y-4">
              {hasColors && (
                <VariantGroupEditor
                  title="الألوان المتاحة"
                  placeholder="مثال: أسود، ذهبي، وردي، أبيض..."
                  icon={Palette}
                  items={colors}
                  onAdd={(item) => setColors((prev) => [...prev, item])}
                  onRemove={(id) => setColors((prev) => prev.filter((x, i) => (x.id || String(i)) !== id))}
                  basePriceDisplay={finalSalePrice}
                />
              )}

              {hasSizes && (
                <VariantGroupEditor
                  title="المقاسات / الأحجام المتاحة"
                  placeholder="مثال: صغير، وسط، كبير أو S / M / L / XL..."
                  icon={Ruler}
                  items={sizes}
                  onAdd={(item) => setSizes((prev) => [...prev, item])}
                  onRemove={(id) => setSizes((prev) => prev.filter((x, i) => (x.id || String(i)) !== id))}
                  basePriceDisplay={finalSalePrice}
                />
              )}

              {hasMaterials && (
                <VariantGroupEditor
                  title="الخامات المتاحة"
                  placeholder="مثال: فضة 925، ستانلس، خشب طبيعي، جلد..."
                  icon={Gem}
                  items={materials}
                  onAdd={(item) => setMaterials((prev) => [...prev, item])}
                  onRemove={(id) => setMaterials((prev) => prev.filter((x, i) => (x.id || String(i)) !== id))}
                  onUpdateDetails={(id, newDetails) =>
                    setMaterials((prev) =>
                      prev.map((x, i) =>
                        (x.id || String(i)) === id ? { ...x, details: newDetails } : x
                      )
                    )
                  }
                  showDetails
                  detailsPlaceholder="مثال: جولد بليتد لا يتغير لونه / ضد الصدأ والمياه..."
                  basePriceDisplay={finalSalePrice}
                />
              )}

              {hasShapes && (
                <VariantGroupEditor
                  title="الأشكال / الموديلات المتاحة"
                  placeholder="مثال: قلب، دائري، مربع، كلاسيك..."
                  icon={Shapes}
                  items={shapes}
                  onAdd={(item) => setShapes((prev) => [...prev, item])}
                  onRemove={(id) => setShapes((prev) => prev.filter((x, i) => (x.id || String(i)) !== id))}
                  basePriceDisplay={finalSalePrice}
                />
              )}

              {hasCustomOptions && (
                <VariantGroupEditor
                  title="خيارات / إضافات أخرى"
                  placeholder="مثال: علبة قطيفة، كارت صوتي، شريطة ستان..."
                  icon={Package}
                  items={customOptions}
                  onAdd={(item) => setCustomOptions((prev) => [...prev, item])}
                  onRemove={(id) => setCustomOptions((prev) => prev.filter((x, i) => (x.id || String(i)) !== id))}
                  basePriceDisplay={finalSalePrice}
                  customTitle={customOptionsLabel}
                  onCustomTitleChange={setCustomOptionsLabel}
                />
              )}
            </div>
          </div>

          {/* Printable / Engravable Toggle */}
          <div className="p-5 sm:p-6 rounded-md bg-[var(--card-bg)] border border-[var(--border-color)] space-y-4">
            <div>
              <h2 className="text-base font-black text-[var(--text-main)]">قابلية الطباعة أو الحفر</h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                لو فعّلت أي خيار هنا، المنتج بيظهر تلقائي في فلتر "هدايا قابلة للطباعة أو الحفر" والعميل بيدخل صوره أو نصه وقت الطلب.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div
                className={cn(
                  'p-4 rounded-sm border transition-all space-y-3',
                  isPrintable
                    ? 'border-[var(--text-main)] bg-[var(--bg-secondary)]/60'
                    : 'border-[var(--border-color)]'
                )}
              >
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isPrintable}
                    onChange={(e) => setIsPrintable(e.target.checked)}
                    className="w-4 h-4 accent-black dark:accent-white"
                  />
                  <Printer className="h-4 w-4 text-[var(--text-main)]" />
                  <span className="text-sm font-extrabold text-[var(--text-main)]">قابل للطباعة (رفع صور)</span>
                </label>
                {isPrintable && (
                  <Input
                    label="أقصى عدد صور يرفعها العميل"
                    type="number"
                    min="1"
                    max="10"
                    value={maxPhotos}
                    onChange={(e) => setMaxPhotos(e.target.value)}
                  />
                )}
              </div>

              <div
                className={cn(
                  'p-4 rounded-sm border transition-all space-y-3',
                  isEngravable
                    ? 'border-[var(--text-main)] bg-[var(--bg-secondary)]/60'
                    : 'border-[var(--border-color)]'
                )}
              >
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isEngravable}
                    onChange={(e) => setIsEngravable(e.target.checked)}
                    className="w-4 h-4 accent-black dark:accent-white"
                  />
                  <PenTool className="h-4 w-4 text-[var(--text-main)]" />
                  <span className="text-sm font-extrabold text-[var(--text-main)]">قابل للحفر / النقش (كتابة نص)</span>
                </label>
                {isEngravable && (
                  <Input
                    label="أقصى عدد حروف للنص"
                    type="number"
                    min="10"
                    max="200"
                    value={engravingCharLimit}
                    onChange={(e) => setEngravingCharLimit(e.target.value)}
                  />
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <Button
              type="button"
              variant="outline"
              onClick={() => setStep('images')}
              leftIcon={<ChevronRight className="h-4 w-4" />}
            >
              السابق
            </Button>
            <Button
              type="button"
              onClick={() => setStep('seo')}
              rightIcon={<ChevronLeft className="h-4 w-4" />}
            >
              التالي: SEO ومحركات البحث
            </Button>
          </div>
        </div>
      )}

      {/* ============================================================
          STEP 4: REAL SEO & SOCIAL SHARE PREVIEW
         ============================================================ */}
      {step === 'seo' && (
        <div className="space-y-6">
          <div className="p-5 sm:p-6 rounded-md bg-[var(--card-bg)] border border-[var(--border-color)] space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-black text-[var(--text-main)]">
                  بيانات SEO لمحركات البحث ومشاركة الرابط
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  البيانات دي بتشتغل فعلياً في جوجل (Meta Tags + Schema) وبتظهر تلقائي مع صورة المنتج لما تبعت اللينك على واتساب أو فيسبوك.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAutoFillSeo}
                leftIcon={<Globe className="h-3.5 w-3.5" />}
              >
                توليد تلقائي ذكي
              </Button>
            </div>

            <div className="space-y-4">
              <div>
                <Input
                  label="عنوان الـ SEO (Meta Title)"
                  placeholder={nameAr ? `${nameAr} | جيفورا` : 'مثال: بوكس الورد الفاخر - أفضل هدية عيد ميلاد | جيفورا'}
                  value={seoTitleAr}
                  onChange={(e) => setSeoTitleAr(e.target.value)}
                  hint={`الطول الحالي: ${previewSeoTitle.length} / 60 حرف (المثالي لظهور كامل في جوجل)`}
                />
              </div>

              <div>
                <Textarea
                  label="وصف الـ SEO المختصر (Meta Description)"
                  placeholder="وصف جذاب ومختصر يشجع العميل يضغط على الرابط في جوجل أو واتساب..."
                  value={seoDescAr}
                  onChange={(e) => setSeoDescAr(e.target.value)}
                  rows={3}
                  hint={`الطول الحالي: ${previewSeoDesc.length} / 160 حرف`}
                />
              </div>

              <div>
                <Input
                  label="الكلمات المفتاحية للمنتج (Keywords)"
                  placeholder="مثال: بوكس هدايا، هدايا عيد ميلاد، هدية رجالي، جيفورا مصر"
                  value={seoKeywordsInput}
                  onChange={(e) => setSeoKeywordsInput(e.target.value)}
                  hint="افصل بين كل كلمة مفتاحية بفاصلة (، أو ,)"
                />
                {seoKeywordsInput.trim() && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {seoKeywordsInput
                      .split(/[,،\n]+/)
                      .map((k) => k.trim())
                      .filter(Boolean)
                      .map((kw, i) => (
                        <span
                          key={i}
                          className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-main)]"
                        >
                          #{kw}
                        </span>
                      ))}
                  </div>
                )}
              </div>
            </div>

            {/* Live Previews: Google Search + WhatsApp / Social Link Card */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-4 border-t border-[var(--border-color)]">
              {/* Google Search Preview */}
              <div className="p-4 rounded-sm border border-[var(--border-color)] bg-[var(--bg-secondary)]/40 space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-black text-[var(--text-secondary)] uppercase">
                  <Globe className="h-3.5 w-3.5" />
                  <span>معاينة الظهور في Google</span>
                </div>
                <div className="p-3.5 rounded-sm bg-white dark:bg-[#161616] border border-[var(--border-color)] space-y-1">
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400 truncate" dir="ltr">
                    www.givoraegy.com › ar › products › {nameAr.trim().replace(/\s+/g, '-') || 'product'}
                  </p>
                  <p className="text-sm font-bold text-blue-700 dark:text-blue-400 line-clamp-1">
                    {previewSeoTitle}
                  </p>
                  <p className="text-xs text-neutral-600 dark:text-neutral-400 line-clamp-2 leading-relaxed">
                    {previewSeoDesc}
                  </p>
                  {finalSalePrice > 0 && (
                    <p className="text-[11px] text-neutral-500 pt-1 font-semibold">
                      {formatPrice(finalSalePrice, 'EGP', locale)} · متوفر الآن في جيفورا
                    </p>
                  )}
                </div>
              </div>

              {/* WhatsApp / Social Link Preview */}
              <div className="p-4 rounded-sm border border-[var(--border-color)] bg-[var(--bg-secondary)]/40 space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-black text-[var(--text-secondary)] uppercase">
                  <Share2 className="h-3.5 w-3.5" />
                  <span>معاينة اللينك عند المشاركة (واتساب / فيسبوك)</span>
                </div>
                <div className="rounded-sm overflow-hidden bg-white dark:bg-[#161616] border border-[var(--border-color)] flex">
                  <div className="relative w-24 sm:w-28 min-h-[100px] bg-neutral-100 dark:bg-neutral-800 flex-shrink-0">
                    {previewCover ? (
                      <Image src={previewCover} alt="" fill className="object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-neutral-400">
                        <ImageIcon className="h-6 w-6" />
                      </div>
                    )}
                  </div>
                  <div className="p-3 min-w-0 flex-1 flex flex-col justify-center">
                    <span className="text-[10px] font-bold uppercase text-neutral-400">WWW.GIVORAEGY.COM</span>
                    <p className="text-xs sm:text-sm font-extrabold text-[var(--text-main)] line-clamp-1 mt-0.5">
                      {previewSeoTitle}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2 mt-1">
                      {previewSeoDesc}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setStep('details')}
              leftIcon={<ChevronRight className="h-4 w-4" />}
            >
              السابق
            </Button>
            <div className="flex items-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                size="lg"
                isLoading={isSaving}
                onClick={() => handleSaveProduct('draft')}
              >
                حفظ كمسودة
              </Button>
              <Button
                type="button"
                variant="primary"
                size="lg"
                isLoading={isSaving}
                onClick={() => handleSaveProduct('published')}
                className="font-black px-8"
              >
                {editId ? 'حفظ ونشر التعديلات' : 'نشر المنتج الآن'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function NewProductWorkflowPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-4xl mx-auto py-24 flex items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-[var(--text-main)]" />
        </div>
      }
    >
      <ProductFormInner />
    </Suspense>
  );
}
