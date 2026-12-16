'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  Plus,
  Search,
  Eye,
  Pencil,
  Trash2,
  Gift,
  Package,
  ToggleLeft,
  ToggleRight,
  RefreshCw,
  BellRing,
  Link2,
  Check,
  Wand2,
} from 'lucide-react';
import { collection, getDocs, deleteDoc, doc, updateDoc, query, orderBy, getDoc } from 'firebase/firestore';
import { db, adminClientDb, adminAuth } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { QuickPushModal, type QuickPushDraft } from '@/components/admin/notifications/quick-push-modal';
import { formatPrice, calculateDiscount } from '@/lib/utils';
import { getPreferredProductSlug, getShortShareUrl, isCleanAsciiSlug } from '@/lib/utils/short-slug';
import { getAdminAuthHeaders } from '@/lib/firebase/admin-client-headers';
import { getCachedData, setCachedData, invalidateCache } from '@/lib/cache/admin-cache';
import type { Locale, ProductType } from '@/types';

interface RealProductItem {
  id: string;
  name: { ar: string; en: string };
  slug?: { ar?: string; en?: string };
  shortCode?: string;
  productType?: ProductType;
  type?: string;
  status: 'published' | 'draft' | 'hidden' | 'out_of_stock';
  basePrice?: number;
  price?: number;
  discountedPrice?: number;
  costPrice?: number;
  inventory?: number;
  mainCategory?: string;
  updatedAt?: string;
  createdAt?: string;
  images?: Array<{ url: string; fileId?: string; isCover?: boolean } | string>;
}

const TYPE_ICONS: Record<string, any> = {
  gift_box: Gift,
  'gift-box': Gift,
  standard: Package,
  physical: Package,
  printed: Package,
  engraved: Package,
};

const TYPE_LABELS: Record<string, { ar: string; en: string }> = {
  gift_box: { ar: 'بوكس هدايا', en: 'Gift Box' },
  'gift-box': { ar: 'بوكس هدايا', en: 'Gift Box' },
  standard: { ar: 'منتج عادي', en: 'Standard' },
  physical: { ar: 'منتج عادي', en: 'Standard' },
  printed: { ar: 'منتج عادي (طباعة)', en: 'Standard (Printed)' },
  engraved: { ar: 'منتج عادي (حفر)', en: 'Standard (Engraved)' },
};

const STATUS_LABELS: Record<string, { ar: string; en: string }> = {
  published: { ar: 'منشور', en: 'Published' },
  draft: { ar: 'مسودة', en: 'Draft' },
  hidden: { ar: 'مخفي', en: 'Hidden' },
  out_of_stock: { ar: 'نفد المخزون', en: 'Out of Stock' },
};

export function AdminProductsClient({ locale }: { locale: Locale }) {
  const isAr = locale === 'ar';
  const CACHE_KEY = 'admin_products_list';
  const cached = getCachedData<RealProductItem[]>(CACHE_KEY);

  const [products, setProducts] = useState<RealProductItem[]>(cached || []);
  const [isLoading, setIsLoading] = useState(!cached);
  const [isDeleting, setIsDeleting] = useState<string | null>(null);
  const [isToggling, setIsToggling] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [pushDraft, setPushDraft] = useState<QuickPushDraft | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isShorteningSlugs, setIsShorteningSlugs] = useState(false);
  const [shortenFeedback, setShortenFeedback] = useState<string | null>(null);

  const handleCopyShortLink = async (product: RealProductItem) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.givoraegy.com';
    const url = getShortShareUrl(product, origin);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(product.id);
      setTimeout(() => setCopiedId((prev) => (prev === product.id ? null : prev)), 2000);
    } catch {}
  };

  const handleShortenAllSlugs = async () => {
    setIsShorteningSlugs(true);
    setShortenFeedback(null);
    try {
      const headers = await getAdminAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/admin/products/shorten-slugs', {
        method: 'POST',
        headers,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || (isAr ? 'تعذر تحديث الروابط' : 'Failed to update links'));
      }
      invalidateCache(CACHE_KEY);
      await fetchProducts(false);
      setShortenFeedback(
        json.updatedCount > 0
          ? isAr
            ? `تم تقصير وتحديث روابط ${json.updatedCount} منتج بنجاح! كل الروابط القديمة ما زالت تعمل تلقائياً.`
            : `Shortened and updated links for ${json.updatedCount} products! All previous links continue to redirect automatically.`
          : isAr
          ? 'كل روابط المنتجات مختصرة واحترافية بالفعل.'
          : 'All product links are already clean and shortened.'
      );
      setTimeout(() => setShortenFeedback(null), 6000);
    } catch (err: any) {
      alert(err?.message || (isAr ? 'حدث خطأ أثناء تقصير الروابط' : 'An error occurred while shortening links'));
    } finally {
      setIsShorteningSlugs(false);
    }
  };

  const openProductPush = (product: RealProductItem) => {
    const pName =
      (isAr ? product.name?.ar || product.name?.en : product.name?.en || product.name?.ar) ||
      (isAr ? 'منتج مميز من جيفورا' : 'Featured GIVORA Product');
    const base = Number(product.basePrice) || 0;
    const disc = Number(product.discountedPrice) || 0;
    const hasSale = disc > 0 && disc < base;
    const pct = hasSale ? Math.round(((base - disc) / base) * 100) : 0;
    const firstImg = product.images?.find((m) => typeof m !== 'string' && m.isCover) || product.images?.[0];
    const coverImg = typeof firstImg === 'string' ? firstImg : firstImg?.url || '';
    const slug = getPreferredProductSlug(product);

    setPushDraft({
      type: hasSale ? 'discount' : 'new_product',
      contextLabel: isAr ? `إشعار إعلاني للمنتج: ${pName}` : `Promo push for product: ${pName}`,
      title: hasSale
        ? isAr
          ? `عرض خاص بخصم ${pct}% في GIVORA — ${pName}`
          : `Special ${pct}% OFF at GIVORA — ${pName}`
        : isAr
        ? `اختيار مميز من GIVORA — ${pName}`
        : `Featured from GIVORA — ${pName}`,
      body: hasSale
        ? isAr
          ? `اطلبه الآن بسعر ${disc} ج.م بدلاً من ${base} ج.م قبل انتهاء العرض — توصيل سريع لكل مصر!`
          : `Order now for ${disc} EGP instead of ${base} EGP before the offer ends — fast delivery across Egypt!`
        : isAr
        ? `متوفر الآن بسعر ${base} ج.م في تطبيق GIVORA — اكتشف تفاصيله واطلبه قبل نفاد الكمية!`
        : `Available now for ${base} EGP in the GIVORA app — explore details and order while stock lasts!`,
      image: coverImg,
      url: `/${locale}/products/${encodeURIComponent(slug)}`,
    });
  };

  // Fetch real products from Firestore
  const fetchProducts = async (isBackground = false) => {
    if (!isBackground) setIsLoading(true);
    try {
      const q = query(collection(db, COLLECTIONS.PRODUCTS), orderBy('createdAt', 'desc'));
      const snap = await getDocs(q);
      const list: RealProductItem[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: typeof data.name === 'object' ? data.name : { ar: data.name || '', en: data.name || '' },
          slug: typeof data.slug === 'object' ? data.slug : { ar: data.slug || '', en: data.slug || '' },
          shortCode: data.shortCode || '',
          productType: data.productType || (data.type === 'gift-box' ? 'gift_box' : 'standard'),
          type: data.type || 'standard',
          status: data.status || 'draft',
          basePrice: data.basePrice ?? data.price ?? 0,
          discountedPrice: data.discountedPrice,
          costPrice: data.costPrice,
          inventory: data.inventory ?? 0,
          mainCategory: data.mainCategory || 'general',
          updatedAt: data.updatedAt ? new Date(data.updatedAt).toLocaleDateString(isAr ? 'ar-EG' : 'en-US') : '—',
          createdAt: data.createdAt,
          images: data.images || [],
        };
      });
      setProducts(list);
      setCachedData(CACHE_KEY, list);
    } catch (err) {
      console.error('Failed to fetch real products from Firestore:', err);
      // Fallback query without orderBy if index is building
      try {
        const fallbackSnap = await getDocs(collection(db, COLLECTIONS.PRODUCTS));
        const list: RealProductItem[] = fallbackSnap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: typeof data.name === 'object' ? data.name : { ar: data.name || '', en: data.name || '' },
            productType: data.productType || (data.type === 'gift-box' ? 'gift_box' : 'standard'),
            type: data.type || 'standard',
            status: data.status || 'draft',
            basePrice: data.basePrice ?? data.price ?? 0,
            discountedPrice: data.discountedPrice,
            costPrice: data.costPrice,
            inventory: data.inventory ?? 0,
            mainCategory: data.mainCategory || 'general',
            updatedAt: data.updatedAt ? new Date(data.updatedAt).toLocaleDateString(isAr ? 'ar-EG' : 'en-US') : '—',
            createdAt: data.createdAt,
            images: data.images || [],
          };
        });
        setProducts(list);
        setCachedData(CACHE_KEY, list);
      } catch (innerErr) {
        console.error('Fallback query also failed:', innerErr);
        setProducts([]);
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchProducts(!!cached);
  }, []);

  const revalidateStoreProducts = async (productId: string, slug?: { ar?: string; en?: string }) => {
    try {
      await fetch('/api/admin/products/revalidate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId,
          slugAr: slug?.ar || '',
          slugEn: slug?.en || '',
        }),
      });
    } catch (_) {}
  };

  const handleDelete = async (id: string) => {
    setIsDeleting(id);
    const targetProduct = products.find((p) => p.id === id);
    const writeDb = adminAuth.currentUser ? adminClientDb : db;
    let deletedOk = false;
    let errorMessage = '';

    // 1. Primary: Authenticated server API delete (works with Admin Session Cookie + Service Account)
    try {
      const headers = await getAdminAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`/api/admin/products?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
        body: JSON.stringify({ productId: id }),
      });
      if (res.ok) {
        deletedOk = true;
      } else {
        const errJson = await res.json().catch(() => ({}));
        errorMessage = errJson?.error || '';
      }
    } catch (serverErr: any) {
      errorMessage = serverErr?.message || '';
    }

    // 2. Fallback: Client Firestore delete
    if (!deletedOk) {
      try {
        await deleteDoc(doc(writeDb, COLLECTIONS.PRODUCTS, id));
        const checkSnap = await getDoc(doc(writeDb, COLLECTIONS.PRODUCTS, id));
        if (!checkSnap.exists()) {
          deletedOk = true;
        }
      } catch (clientErr: any) {
        console.warn('Client delete fallback failed:', clientErr);
        errorMessage = errorMessage || clientErr?.message || '';
      }
    }

    // 3. Final fallback: legacy revalidate DELETE endpoint
    if (!deletedOk) {
      try {
        const idToken = adminAuth.currentUser ? await adminAuth.currentUser.getIdToken(true) : '';
        const res = await fetch('/api/admin/products/revalidate', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ productId: id, idToken }),
        });
        if (res.ok) {
          deletedOk = true;
        } else {
          const errJson = await res.json().catch(() => ({}));
          errorMessage =
            errJson?.error ||
            errorMessage ||
            (isAr ? 'تعذر حذف المنتج من قاعدة البيانات' : 'Failed to delete product from database');
        }
      } catch (serverErr: any) {
        errorMessage = serverErr?.message || errorMessage;
      }
    }

    if (deletedOk) {
      setProducts((prev) => {
        const next = prev.filter((p) => p.id !== id);
        setCachedData(CACHE_KEY, next);
        return next;
      });
      invalidateCache(CACHE_KEY);
      setSelectedIds((prev) => prev.filter((x) => x !== id));
      setDeleteConfirmId(null);
      await revalidateStoreProducts(id, targetProduct?.slug);
    } else {
      alert(
        isAr
          ? `فشل حذف المنتج من قاعدة البيانات. تأكد من تسجيل الدخول بحساب المشرف وحاول مرة أخرى.\n(${errorMessage})`
          : `Failed to delete product: ${errorMessage}`
      );
    }

    setIsDeleting(null);
  };

  const handleToggleStatus = async (product: RealProductItem) => {
    const nextStatus: RealProductItem['status'] = product.status === 'published' ? 'draft' : 'published';
    setIsToggling(product.id);
    const writeDb = adminAuth.currentUser ? adminClientDb : db;
    try {
      const headers = await getAdminAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/admin/products', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          productId: product.id,
          updates: { status: nextStatus },
        }),
      });
      if (!res.ok) {
        await updateDoc(doc(writeDb, COLLECTIONS.PRODUCTS, product.id), {
          status: nextStatus,
          updatedAt: new Date().toISOString(),
        });
      }
      setProducts((prev) => {
        const next = prev.map((p) => (p.id === product.id ? { ...p, status: nextStatus } : p));
        setCachedData(CACHE_KEY, next);
        return next;
      });
      invalidateCache(CACHE_KEY);
      await revalidateStoreProducts(product.id, product.slug);
    } catch (err: any) {
      console.error('Failed to toggle product status:', err);
      alert(
        isAr
          ? `تعذر تحديث حالة المنتج. تأكد من صلاحيات المشرف.\n(${err?.message || ''})`
          : `Failed to update status: ${err?.message || ''}`
      );
    } finally {
      setIsToggling(null);
    }
  };

  // Counts
  const totalCount = products.length;
  const publishedCount = products.filter((p) => p.status === 'published').length;
  const draftCount = products.filter((p) => p.status === 'draft').length;
  const lowStockCount = products.filter((p) => (p.inventory || 0) <= 5).length;

  const [statusTab, setStatusTab] = useState<'all' | 'published' | 'draft' | 'low_stock'>('all');

  const filtered = products.filter((p) => {
    const nameStr = (p.name?.[locale] || p.name?.ar || '').toLowerCase();
    const matchesSearch = nameStr.includes(search.toLowerCase());
    const actualType = p.productType || p.type || 'standard';
    const matchesType = typeFilter === 'all' || actualType === typeFilter;
    const matchesStatus =
      statusTab === 'all'
        ? true
        : statusTab === 'published'
        ? p.status === 'published'
        : statusTab === 'draft'
        ? p.status === 'draft'
        : (p.inventory || 0) <= 5;
    return matchesSearch && matchesType && matchesStatus;
  });

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-white">
            {isAr ? 'كتالوج المنتجات وبوكسات الهدايا' : 'Product Catalog'}
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            {isAr
              ? `بيانات حية مباشرة من قاعدة البيانات • إجمالي ${products.length} منتج مسجل`
              : `Live database records • Total ${products.length} products registered`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {products.some((p) => !isCleanAsciiSlug(p.slug?.ar) || !p.shortCode) && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleShortenAllSlugs}
              isLoading={isShorteningSlugs}
              leftIcon={<Wand2 className="h-3.5 w-3.5 text-[#D4AF37]" />}
            >
              {isAr ? 'تقصير كل الروابط' : 'Shorten All Links'}
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchProducts(false)}
            isLoading={isLoading}
            leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />}
          >
            {isAr ? 'تحديث' : 'Refresh'}
          </Button>
          <Link href={`/${locale}/admin/products/new`}>
            <Button leftIcon={<Plus className="h-4 w-4" />}>
              {isAr ? 'إضافة منتج جديد' : 'Add Product'}
            </Button>
          </Link>
        </div>
      </div>

      {shortenFeedback && (
        <div className="p-3.5 rounded-md bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
          <Check className="h-4 w-4 shrink-0" />
          <span>{shortenFeedback}</span>
        </div>
      )}

      {/* KPI Stats Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setStatusTab('all')}
          className={`p-4 rounded-md border text-start transition-all cursor-pointer ${
            statusTab === 'all'
              ? 'border-black dark:border-white bg-black/5 dark:bg-white/5 shadow-xs'
              : 'border-[var(--border-color)] bg-[var(--card-bg)] hover:border-black/30'
          }`}
        >
          <span className="text-xs font-bold text-[var(--text-secondary)] block">
            {isAr ? 'إجمالي المنتجات' : 'Total Products'}
          </span>
          <span className="text-xl font-black text-[var(--text-main)] block mt-1">{totalCount}</span>
        </button>

        <button
          type="button"
          onClick={() => setStatusTab('published')}
          className={`p-4 rounded-md border text-start transition-all cursor-pointer ${
            statusTab === 'published'
              ? 'border-emerald-600 bg-emerald-500/10 shadow-xs'
              : 'border-[var(--border-color)] bg-[var(--card-bg)] hover:border-emerald-500/30'
          }`}
        >
          <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 block">
            {isAr ? 'منشور بالمتجر' : 'Published'}
          </span>
          <span className="text-xl font-black text-emerald-700 dark:text-emerald-300 block mt-1">{publishedCount}</span>
        </button>

        <button
          type="button"
          onClick={() => setStatusTab('draft')}
          className={`p-4 rounded-md border text-start transition-all cursor-pointer ${
            statusTab === 'draft'
              ? 'border-neutral-600 bg-neutral-500/10 shadow-xs'
              : 'border-[var(--border-color)] bg-[var(--card-bg)] hover:border-neutral-400'
          }`}
        >
          <span className="text-xs font-bold text-neutral-500 block">
            {isAr ? 'مسودات قيد التجهيز' : 'Drafts'}
          </span>
          <span className="text-xl font-black text-neutral-800 dark:text-neutral-200 block mt-1">{draftCount}</span>
        </button>

        <button
          type="button"
          onClick={() => setStatusTab('low_stock')}
          className={`p-4 rounded-md border text-start transition-all cursor-pointer ${
            statusTab === 'low_stock'
              ? 'border-amber-600 bg-amber-500/10 shadow-xs'
              : 'border-[var(--border-color)] bg-[var(--card-bg)] hover:border-amber-400'
          }`}
        >
          <span className="text-xs font-bold text-amber-600 dark:text-amber-400 block">
            {isAr ? 'نقص مخزون (≤ 5)' : 'Low Stock (≤ 5)'}
          </span>
          <span className="text-xl font-black text-amber-600 dark:text-amber-400 block mt-1">{lowStockCount}</span>
        </button>
      </div>

      {/* Filters bar */}
      <div className="bg-white dark:bg-[#1A1A1A] rounded-sm border border-neutral-200 dark:border-neutral-800 p-4 flex flex-wrap gap-3 items-center">
        <div className="flex-1 min-w-[220px]">
          <Input
            placeholder={isAr ? 'بحث عن منتج بالاسم في قاعدة البيانات...' : 'Search live products...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftElement={<Search className="h-4 w-4" />}
          />
        </div>
        <div className="flex items-center gap-2">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="h-11 px-3 rounded-sm border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-semibold text-neutral-800 dark:text-neutral-200 focus:outline-none"
          >
            <option value="all">{isAr ? 'جميع مسارات الصنع' : 'All Workflows'}</option>
            <option value="gift_box">{isAr ? 'بوكسات هدايا' : 'Gift Boxes'}</option>
            <option value="standard">{isAr ? 'منتجات قياسية' : 'Standard'}</option>
            <option value="printed">{isAr ? 'منتجات مطبوعة' : 'Printed'}</option>
            <option value="engraved">{isAr ? 'منتجات محفورة' : 'Engraved'}</option>
          </select>
        </div>
      </div>

      {/* Loading state */}
      {isLoading && (
        <div className="bg-white dark:bg-[#1A1A1A] rounded-sm border border-neutral-200 dark:border-neutral-800 p-8 space-y-4">
          <div className="flex items-center justify-center gap-3 py-12 text-neutral-500">
            <RefreshCw className="h-5 w-5 animate-spin text-neutral-900 dark:text-white" />
            <span className="text-sm font-medium">
              {isAr ? 'جاري تحميل كتالوج المنتجات من قاعدة البيانات...' : 'Loading products from database...'}
            </span>
          </div>
        </div>
      )}

      {/* Empty State — No mock data */}
      {!isLoading && products.length === 0 && (
        <div className="bg-white dark:bg-[#1A1A1A] rounded-sm border border-neutral-200 dark:border-neutral-800 p-12 text-center">
          <div className="w-16 h-16 rounded-sm bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 flex items-center justify-center mx-auto mb-4 text-neutral-900 dark:text-white">
            <Gift className="h-8 w-8 stroke-[1.2]" />
          </div>
          <h3 className="text-base font-bold text-neutral-900 dark:text-white mb-1">
            {isAr ? 'كتالوج المنتجات فارغ حالياً' : 'Product Catalog is Empty'}
          </h3>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-md mx-auto mb-6 leading-relaxed">
            {isAr
              ? 'لا توجد منتجات مضافة بعد. ابدأ بإضافة أول منتج ليظهر في المتجر فوراً.'
              : 'No products added yet. Create your first product to publish it to the store.'}
          </p>
          <Link href={`/${locale}/admin/products/new`}>
            <Button size="lg" leftIcon={<Plus className="h-4 w-4" />}>
              {isAr ? 'إضافة أول منتج للكتالوج' : 'Create First Product'}
            </Button>
          </Link>
        </div>
      )}

      {/* Products List — Mobile Cards (< md) + Desktop Table (>= md) */}
      {!isLoading && products.length > 0 && (
        <>
          {/* Mobile Product Cards */}
          <div className="md:hidden space-y-3">
            {filtered.map((product) => {
              const actualType = product.productType || product.type || 'standard';
              const Icon = TYPE_ICONS[actualType] || Package;
              const firstImg = product.images?.[0];
              const imgUrl = typeof firstImg === 'string' ? firstImg : firstImg?.url;

              return (
                <div
                  key={product.id}
                  className="p-3.5 rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#1A1A1A] shadow-xs space-y-3"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-16 h-16 rounded-sm bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 overflow-hidden flex items-center justify-center flex-shrink-0 relative">
                      {imgUrl ? (
                        <Image
                          src={imgUrl}
                          alt={product.name[locale] || product.name.ar}
                          fill
                          className="object-cover"
                        />
                      ) : (
                        <Icon className="h-5 w-5 text-neutral-500" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-sm text-neutral-900 dark:text-white line-clamp-2 leading-snug">
                        {product.name[locale] || product.name.ar || (isAr ? 'منتج بدون اسم' : 'Untitled')}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 mt-1.5">
                        {product.discountedPrice && product.discountedPrice < (product.basePrice || 0) ? (
                          <div className="flex items-center gap-1.5">
                            <span className="font-extrabold text-sm text-neutral-900 dark:text-white">
                              {formatPrice(product.discountedPrice, 'EGP', locale)}
                            </span>
                            <span className="text-xs text-neutral-400 line-through">
                              {formatPrice(product.basePrice || 0, 'EGP', locale)}
                            </span>
                          </div>
                        ) : (
                          <span className="font-extrabold text-sm text-neutral-900 dark:text-white">
                            {formatPrice(product.basePrice || 0, 'EGP', locale)}
                          </span>
                        )}
                        <span className="text-[11px] font-semibold text-neutral-500">
                          • {product.inventory} {isAr ? 'قطعة' : 'units'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-neutral-100 dark:border-neutral-800">
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(product)}
                      disabled={isToggling === product.id}
                      className="inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Badge variant={product.status === 'published' ? 'success' : 'default'}>
                        {STATUS_LABELS[product.status]?.[locale] || product.status}
                      </Badge>
                      {product.status === 'published' ? (
                        <ToggleRight className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <ToggleLeft className="h-4 w-4 text-neutral-400" />
                      )}
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openProductPush(product)}
                        className="px-2.5 py-1.5 rounded-xs bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 text-xs font-bold inline-flex items-center gap-1 cursor-pointer hover:opacity-90"
                        title={isAr ? 'إرسال إشعار إعلاني بهذا المنتج' : 'Send push notification for this product'}
                      >
                        <BellRing className="h-3.5 w-3.5 text-[#D4AF37]" />
                        <span>{isAr ? 'إشعار' : 'Push'}</span>
                      </button>
                      <Link
                        href={`/${locale}/admin/products/new?edit=${product.id}`}
                        className="px-2.5 py-1.5 rounded-xs border border-neutral-200 dark:border-neutral-700 text-xs font-bold text-neutral-800 dark:text-neutral-200 inline-flex items-center gap-1"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>{isAr ? 'تعديل' : 'Edit'}</span>
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleCopyShortLink(product)}
                        className="p-1.5 rounded-xs border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 cursor-pointer"
                        title={isAr ? 'نسخ الرابط المختصر' : 'Copy short link'}
                        aria-label={isAr ? 'نسخ الرابط المختصر' : 'Copy short link'}
                      >
                        {copiedId === product.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <Link2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <Link
                        href={`/${locale}/products/${encodeURIComponent(getPreferredProductSlug(product))}`}
                        target="_blank"
                        className="p-1.5 rounded-xs border border-neutral-200 dark:border-neutral-700 text-neutral-500"
                        aria-label={isAr ? 'معاينة' : 'Preview'}
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </Link>
                      {deleteConfirmId === product.id ? (
                        <div className="inline-flex items-center gap-1 bg-red-50 dark:bg-red-950/40 p-1 rounded-xs border border-red-200 dark:border-red-800">
                          <button
                            type="button"
                            onClick={() => handleDelete(product.id)}
                            disabled={isDeleting === product.id}
                            className="px-2 py-0.5 bg-red-600 text-white text-[10px] font-bold rounded-xs"
                          >
                            {isAr ? 'حذف' : 'Yes'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteConfirmId(null)}
                            className="px-1.5 py-0.5 text-neutral-500 text-[10px]"
                          >
                            {isAr ? 'إلغاء' : 'No'}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmId(product.id)}
                          className="p-1.5 rounded-xs border border-red-200 dark:border-red-900/50 text-red-500"
                          aria-label={isAr ? 'حذف' : 'Delete'}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block bg-white dark:bg-[#1A1A1A] rounded-sm border border-neutral-200 dark:border-neutral-800 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="admin-table">
              <thead>
                <tr>
                  <th className="w-10">
                    <input
                      type="checkbox"
                      onChange={(e) => setSelectedIds(e.target.checked ? filtered.map((p) => p.id) : [])}
                      checked={selectedIds.length === filtered.length && filtered.length > 0}
                      className="accent-black dark:accent-white"
                    />
                  </th>
                  <th>{isAr ? 'المنتج' : 'Product'}</th>
                  <th>{isAr ? 'مسار الصنع / النوع' : 'Type / Workflow'}</th>
                  <th>{isAr ? 'الحالة' : 'Status'}</th>
                  <th>{isAr ? 'السعر' : 'Price'}</th>
                  <th>{isAr ? 'المخزون' : 'Stock'}</th>
                  <th>{isAr ? 'آخر تحديث' : 'Updated'}</th>
                  <th className="text-end">{isAr ? 'الإجراءات' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((product) => {
                  const actualType = product.productType || product.type || 'standard';
                  const Icon = TYPE_ICONS[actualType] || Package;
                  const firstImg = product.images?.[0];
                  const imgUrl = typeof firstImg === 'string' ? firstImg : firstImg?.url;

                  return (
                    <tr key={product.id}>
                      <td>
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(product.id)}
                          onChange={() => toggleSelect(product.id)}
                          className="accent-black dark:accent-white"
                        />
                      </td>
                      <td>
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-sm bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 overflow-hidden flex items-center justify-center text-neutral-800 dark:text-neutral-200 flex-shrink-0 relative">
                            {imgUrl ? (
                              <Image
                                src={imgUrl}
                                alt={product.name[locale] || product.name.ar}
                                fill
                                className="object-cover"
                              />
                            ) : (
                              <Icon className="h-4 w-4 stroke-[1.5]" />
                            )}
                          </div>
                          <div>
                            <p className="font-bold text-sm sm:text-base text-neutral-900 dark:text-white leading-snug">
                              {product.name[locale] || product.name.ar || (isAr ? 'منتج بدون اسم' : 'Untitled')}
                            </p>
                            <p className="text-xs text-neutral-400 dark:text-neutral-500 font-mono mt-0.5">
                              ID: {product.id.slice(0, 8)}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="text-xs font-bold px-2.5 py-1 rounded-xs border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200">
                          {TYPE_LABELS[actualType]?.[locale] || actualType}
                        </span>
                      </td>
                      <td>
                        <button
                          onClick={() => handleToggleStatus(product)}
                          disabled={isToggling === product.id}
                          className="inline-flex items-center gap-1.5 cursor-pointer transition-opacity disabled:opacity-50"
                          title={isAr ? 'انقر لتغيير الحالة' : 'Click to toggle status'}
                        >
                          <Badge variant={product.status === 'published' ? 'success' : 'default'}>
                            {STATUS_LABELS[product.status]?.[locale] || product.status}
                          </Badge>
                          {product.status === 'published' ? (
                            <ToggleRight className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <ToggleLeft className="h-4 w-4 text-neutral-400" />
                          )}
                        </button>
                      </td>
                      <td className="font-bold text-sm sm:text-base text-neutral-900 dark:text-white">
                        {product.discountedPrice && product.discountedPrice < (product.basePrice || 0) ? (
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span>{formatPrice(product.discountedPrice, 'EGP', locale)}</span>
                              <span className="text-[10px] font-black px-1.5 py-0.5 rounded-xs bg-red-600 text-white">
                                -{calculateDiscount(product.basePrice || 0, product.discountedPrice)}%
                              </span>
                            </div>
                            <span className="block text-xs text-neutral-400 line-through font-normal">
                              {formatPrice(product.basePrice || 0, 'EGP', locale)}
                            </span>
                          </div>
                        ) : (
                          <span>{formatPrice(product.basePrice || 0, 'EGP', locale)}</span>
                        )}
                        {product.costPrice && product.costPrice > 0 && (
                          <span className="block text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                            {isAr ? 'ربح:' : 'Profit:'}{' '}
                            {formatPrice(
                              ((product.discountedPrice && product.discountedPrice < (product.basePrice || 0)
                                ? product.discountedPrice
                                : product.basePrice || 0) - product.costPrice),
                              'EGP',
                              locale
                            )}
                          </span>
                        )}
                      </td>
                      <td>
                        <span
                          className={`text-sm font-semibold ${
                            (product.inventory || 0) <= 5
                              ? 'text-amber-600 dark:text-amber-400 font-bold'
                              : 'text-neutral-700 dark:text-neutral-300'
                          }`}
                        >
                          {product.inventory} {isAr ? 'قطعة' : 'units'}
                        </span>
                      </td>
                      <td className="text-xs text-neutral-400 dark:text-neutral-500 font-mono">
                        {product.updatedAt}
                      </td>
                      <td className="text-end">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openProductPush(product)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-xs bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 hover:opacity-90 text-[11px] font-bold transition-opacity cursor-pointer"
                            title={
                              isAr
                                ? 'إرسال إشعار إعلاني بهذا المنتج لكل عملاء التطبيق'
                                : 'Send push notification for this product to all app customers'
                            }
                          >
                            <BellRing className="h-3 w-3 text-[#D4AF37]" />
                            <span>{isAr ? 'إرسال إشعار' : 'Send Push'}</span>
                          </button>

                          <Link href={`/${locale}/admin/products/new?edit=${product.id}`}>
                            <button
                              className="p-1.5 text-neutral-500 hover:text-black dark:hover:text-white rounded-xs transition-colors"
                              title={isAr ? 'تعديل المنتج' : 'Edit Product'}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          </Link>

                          <button
                            type="button"
                            onClick={() => handleCopyShortLink(product)}
                            className="p-1.5 text-neutral-500 hover:text-black dark:hover:text-white rounded-xs transition-colors cursor-pointer"
                            title={
                              copiedId === product.id
                                ? isAr
                                  ? 'تم نسخ الرابط المختصر!'
                                  : 'Short link copied!'
                                : isAr
                                ? 'نسخ الرابط المختصر (/p/...)'
                                : 'Copy short link (/p/...)'
                            }
                          >
                            {copiedId === product.id ? (
                              <Check className="h-3.5 w-3.5 text-emerald-500" />
                            ) : (
                              <Link2 className="h-3.5 w-3.5" />
                            )}
                          </button>

                          <Link href={`/${locale}/products/${encodeURIComponent(getPreferredProductSlug(product))}`} target="_blank">
                            <button
                              className="p-1.5 text-neutral-400 hover:text-black dark:hover:text-white rounded-xs transition-colors"
                              title={isAr ? 'معاينة في المتجر' : 'View in Store'}
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                          </Link>

                          {deleteConfirmId === product.id ? (
                            <div className="inline-flex items-center gap-1 bg-red-50 dark:bg-red-950/40 p-1 rounded-xs border border-red-200 dark:border-red-800">
                              <span className="text-[10px] font-bold text-red-600 dark:text-red-400 px-1">
                                {isAr ? 'تأكيد الحذف؟' : 'Confirm?'}
                              </span>
                              <button
                                onClick={() => handleDelete(product.id)}
                                disabled={isDeleting === product.id}
                                className="px-2 py-0.5 bg-red-600 text-white text-[10px] font-bold rounded-xs hover:bg-red-700 transition-colors"
                              >
                                {isAr ? 'نعم' : 'Yes'}
                              </button>
                              <button
                                onClick={() => setDeleteConfirmId(null)}
                                className="px-1.5 py-0.5 text-neutral-500 text-[10px] hover:text-black dark:hover:text-white"
                              >
                                {isAr ? 'إلغاء' : 'Cancel'}
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => setDeleteConfirmId(product.id)}
                              className="p-1.5 text-neutral-400 hover:text-red-500 rounded-xs transition-colors"
                              title={isAr ? 'حذف من قاعدة البيانات' : 'Delete'}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </div>
        </>
      )}

      <QuickPushModal draft={pushDraft} onClose={() => setPushDraft(null)} />
    </div>
  );
}
