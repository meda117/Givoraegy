'use client';
import { useState, useEffect } from 'react';
import { useLocale } from 'next-intl';
import {
  Plus,
  Trash2,
  Globe,
  RefreshCw,
  Tags,
  Eye,
  EyeOff,
  ChevronUp,
  ChevronDown,
  Edit2,
  Check,
  X,
  Layers,
  FolderPlus,
  ArrowUpDown,
} from 'lucide-react';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { ImageKitUploader } from '@/components/admin/media/imagekit-uploader';
import {
  getMainCategories,
  saveMainCategories,
  DEFAULT_MAIN_CATEGORIES,
} from '@/lib/firebase/categories';
import type { MainCategoryConfig, SubCategoryConfig, Locale } from '@/types';

export default function AdminCategoriesPage() {
  const locale = (useLocale() === 'en' ? 'en' : 'ar') as Locale;
  const isAr = locale === 'ar';

  const [mainCategories, setMainCategories] = useState<MainCategoryConfig[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Expanded Main Category ID for subcategories accordion
  const [expandedCatId, setExpandedCatId] = useState<string | null>(null);

  // Modal: Add / Edit Main Category
  const [showMainCatModal, setShowMainCatModal] = useState(false);
  const [editingMainCat, setEditingMainCat] = useState<MainCategoryConfig | null>(null);
  const [mainNameAr, setMainNameAr] = useState('');
  const [mainNameEn, setMainNameEn] = useState('');
  const [mainSlug, setMainSlug] = useState('');
  const [mainDescAr, setMainDescAr] = useState('');
  const [mainBadgeAr, setMainBadgeAr] = useState('');
  const [mainImageUrl, setMainImageUrl] = useState('');
  const [isTranslatingMain, setIsTranslatingMain] = useState(false);

  // Modal: Add / Edit Subcategory
  const [showSubModal, setShowSubModal] = useState(false);
  const [targetParentId, setTargetParentId] = useState<string | null>(null);
  const [editingSub, setEditingSub] = useState<SubCategoryConfig | null>(null);
  const [subNameAr, setSubNameAr] = useState('');
  const [subNameEn, setSubNameEn] = useState('');
  const [subSlug, setSubSlug] = useState('');
  const [isTranslatingSub, setIsTranslatingSub] = useState(false);

  // Load Main Categories on Mount
  const loadCategories = async (force = false) => {
    setIsLoading(true);
    try {
      const items = await getMainCategories(force);
      setMainCategories(items);
      if (items.length > 0 && !expandedCatId) {
        setExpandedCatId(items[0].id);
      }
    } catch (err) {
      console.error('Failed to load categories:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadCategories();
  }, []);

  // Helper to persist to Firestore
  const persistCategories = async (updated: MainCategoryConfig[]) => {
    setIsSaving(true);
    try {
      await saveMainCategories(updated);
      setMainCategories(updated);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2000);
    } catch (err) {
      console.error('Failed to persist categories:', err);
      alert(isAr ? 'حدث خطأ أثناء حفظ التغييرات' : 'Failed to save changes');
    } finally {
      setIsSaving(false);
    }
  };

  // Reorder Main Categories
  const moveMainCat = (index: number, direction: 'up' | 'down') => {
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= mainCategories.length) return;

    const copy = [...mainCategories];
    const temp = copy[index];
    copy[index] = copy[target];
    copy[target] = temp;

    // Normalize order numbers 1..N
    const reordered = copy.map((item, idx) => ({ ...item, order: idx + 1 }));
    persistCategories(reordered);
  };

  // Toggle Main Category Visibility
  const toggleMainCatVisibility = (id: string) => {
    const updated = mainCategories.map((c) =>
      c.id === id ? { ...c, isVisible: !c.isVisible } : c
    );
    persistCategories(updated);
  };

  // Delete Main Category
  const deleteMainCat = (id: string) => {
    if (
      !confirm(
        isAr
          ? 'هل أنت متأكد من حذف هذا القسم الرئيسي وجميع أقسامه الفرعية؟'
          : 'Are you sure you want to delete this main category and its subcategories?'
      )
    )
      return;

    const filtered = mainCategories.filter((c) => c.id !== id);
    const reordered = filtered.map((c, idx) => ({ ...c, order: idx + 1 }));
    persistCategories(reordered);
    if (expandedCatId === id) setExpandedCatId(reordered[0]?.id || null);
  };

  // Open Main Category Modal (Add or Edit)
  const openAddMainCatModal = () => {
    setEditingMainCat(null);
    setMainNameAr('');
    setMainNameEn('');
    setMainSlug('');
    setMainDescAr('');
    setMainBadgeAr('');
    setMainImageUrl('');
    setShowMainCatModal(true);
  };

  const openEditMainCatModal = (cat: MainCategoryConfig) => {
    setEditingMainCat(cat);
    setMainNameAr(cat.name?.ar || '');
    setMainNameEn(cat.name?.en || '');
    setMainSlug(cat.slug || cat.id);
    setMainDescAr(cat.description?.ar || '');
    setMainBadgeAr(cat.badge?.ar || '');
    setMainImageUrl(cat.imageUrl || '');
    setShowMainCatModal(true);
  };

  // Auto-translate Main Category name
  const handleAutoTranslateMain = async () => {
    if (!mainNameAr.trim()) return;
    setIsTranslatingMain(true);
    try {
      const res = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: mainNameAr.trim(), from: 'ar', to: 'en' }),
      });
      const data = await res.json();
      if (data.translatedText) {
        setMainNameEn(data.translatedText);
        if (!mainSlug) {
          setMainSlug(
            data.translatedText
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-|-$/g, '')
          );
        }
      }
    } catch (_) {
      setMainNameEn(mainNameAr);
    } finally {
      setIsTranslatingMain(false);
    }
  };

  // Save Main Category Form (Create or Update)
  const handleSaveMainCat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mainNameAr.trim()) return;

    let finalEn = mainNameEn.trim();
    if (!finalEn) {
      try {
        const res = await fetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: mainNameAr.trim(), from: 'ar', to: 'en' }),
        });
        const data = await res.json();
        if (data.translatedText) finalEn = data.translatedText;
      } catch (_) {}
    }
    if (!finalEn) finalEn = mainNameAr.trim();

    const finalSlug = (
      mainSlug.trim() ||
      finalEn
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') ||
      `category-${Date.now()}`
    ).toLowerCase();

    if (editingMainCat) {
      // Edit existing
      const updated = mainCategories.map((c) => {
        if (c.id === editingMainCat.id) {
          return {
            ...c,
            slug: finalSlug,
            name: { ar: mainNameAr.trim(), en: finalEn },
            description: { ar: mainDescAr.trim(), en: c.description?.en || '' },
            badge: { ar: mainBadgeAr.trim(), en: c.badge?.en || '' },
            imageUrl: mainImageUrl.trim() || undefined,
            updatedAt: new Date().toISOString(),
          };
        }
        return c;
      });
      await persistCategories(updated);
    } else {
      // Create new
      const newId = `cat_${Date.now()}`;
      const newCat: MainCategoryConfig = {
        id: newId,
        slug: finalSlug,
        name: { ar: mainNameAr.trim(), en: finalEn },
        description: { ar: mainDescAr.trim(), en: '' },
        badge: { ar: mainBadgeAr.trim(), en: '' },
        imageUrl: mainImageUrl.trim() || undefined,
        order: mainCategories.length + 1,
        isVisible: true,
        subcategories: [],
        createdAt: new Date().toISOString(),
      };
      await persistCategories([...mainCategories, newCat]);
      setExpandedCatId(newId);
    }

    setShowMainCatModal(false);
  };

  // --- SUBCATEGORIES MANAGEMENT ---

  // Reorder Subcategories inside a main category
  const moveSubCat = (mainCatId: string, subIndex: number, direction: 'up' | 'down') => {
    const parent = mainCategories.find((c) => c.id === mainCatId);
    if (!parent || !parent.subcategories) return;

    const target = direction === 'up' ? subIndex - 1 : subIndex + 1;
    if (target < 0 || target >= parent.subcategories.length) return;

    const copy = [...parent.subcategories];
    const temp = copy[subIndex];
    copy[subIndex] = copy[target];
    copy[target] = temp;

    const reorderedSubs = copy.map((s, idx) => ({ ...s, order: idx + 1 }));

    const updated = mainCategories.map((c) =>
      c.id === mainCatId ? { ...c, subcategories: reorderedSubs } : c
    );
    persistCategories(updated);
  };

  // Toggle Subcategory Visibility
  const toggleSubVisibility = (mainCatId: string, subId: string) => {
    const updated = mainCategories.map((c) => {
      if (c.id === mainCatId && c.subcategories) {
        return {
          ...c,
          subcategories: c.subcategories.map((s) =>
            s.id === subId ? { ...s, isVisible: !s.isVisible } : s
          ),
        };
      }
      return c;
    });
    persistCategories(updated);
  };

  // Delete Subcategory
  const deleteSubCat = (mainCatId: string, subId: string) => {
    if (!confirm(isAr ? 'هل أنت متأكد من حذف هذا القسم الفرعي؟' : 'Delete subcategory?')) return;

    const updated = mainCategories.map((c) => {
      if (c.id === mainCatId && c.subcategories) {
        const filtered = c.subcategories.filter((s) => s.id !== subId);
        return {
          ...c,
          subcategories: filtered.map((s, idx) => ({ ...s, order: idx + 1 })),
        };
      }
      return c;
    });
    persistCategories(updated);
  };

  // Open Subcategory Modal
  const openAddSubModal = (mainCatId: string) => {
    setTargetParentId(mainCatId);
    setEditingSub(null);
    setSubNameAr('');
    setSubNameEn('');
    setSubSlug('');
    setShowSubModal(true);
  };

  const openEditSubModal = (mainCatId: string, sub: SubCategoryConfig) => {
    setTargetParentId(mainCatId);
    setEditingSub(sub);
    setSubNameAr(sub.name?.ar || '');
    setSubNameEn(sub.name?.en || '');
    setSubSlug(sub.slug || sub.id);
    setShowSubModal(true);
  };

  // Auto-translate Subcategory name
  const handleAutoTranslateSub = async () => {
    if (!subNameAr.trim()) return;
    setIsTranslatingSub(true);
    try {
      const res = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: subNameAr.trim(), from: 'ar', to: 'en' }),
      });
      const data = await res.json();
      if (data.translatedText) {
        setSubNameEn(data.translatedText);
        if (!subSlug) {
          setSubSlug(
            data.translatedText
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-|-$/g, '')
          );
        }
      }
    } catch (_) {
      setSubNameEn(subNameAr);
    } finally {
      setIsTranslatingSub(false);
    }
  };

  // Save Subcategory
  const handleSaveSubCat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetParentId || !subNameAr.trim()) return;

    let finalEn = subNameEn.trim();
    if (!finalEn) {
      try {
        const res = await fetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: subNameAr.trim(), from: 'ar', to: 'en' }),
        });
        const data = await res.json();
        if (data.translatedText) finalEn = data.translatedText;
      } catch (_) {}
    }
    if (!finalEn) finalEn = subNameAr.trim();

    const finalSlug = (
      subSlug.trim() ||
      finalEn
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') ||
      `sub-${Date.now()}`
    ).toLowerCase();

    const updated = mainCategories.map((c) => {
      if (c.id === targetParentId) {
        const currentSubs = c.subcategories || [];
        if (editingSub) {
          // Edit existing
          return {
            ...c,
            subcategories: currentSubs.map((s) =>
              s.id === editingSub.id
                ? {
                    ...s,
                    slug: finalSlug,
                    name: { ar: subNameAr.trim(), en: finalEn },
                  }
                : s
            ),
          };
        } else {
          // Add new subcategory
          const newSubItem: SubCategoryConfig = {
            id: `sub_${Date.now()}`,
            slug: finalSlug,
            name: { ar: subNameAr.trim(), en: finalEn },
            order: currentSubs.length + 1,
            isVisible: true,
          };
          return {
            ...c,
            subcategories: [...currentSubs, newSubItem],
          };
        }
      }
      return c;
    });

    await persistCategories(updated);
    setShowSubModal(false);
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-white">
            {isAr ? 'التحكم في الأقسام الرئيسية والأقسام الفرعية' : 'Main & Subcategory Management'}
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            {isAr
              ? `تحكم كامل في أسماء الأقسام الرئيسية، ترتيب ظهورها في المتجر، وإضافة وتعديل الأقسام الفرعية بداخل كل قسم.`
              : `Configure main store categories, sorting order, and nested subcategories.`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {saveSuccess && (
            <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1 animate-in fade-in">
              <Check className="h-4 w-4 stroke-[3]" />
              <span>{isAr ? 'تم حفظ التعديلات' : 'Saved'}</span>
            </span>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => loadCategories(true)}
            isLoading={isLoading}
            leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />}
          >
            {isAr ? 'تحديث' : 'Refresh'}
          </Button>

          <Button onClick={openAddMainCatModal} leftIcon={<Plus className="h-4 w-4" />}>
            {isAr ? 'إضافة قسم رئيسي جديد' : 'New Main Category'}
          </Button>
        </div>
      </div>

      {/* Loading state */}
      {isLoading && (
        <div className="bg-white dark:bg-[#1A1A1A] rounded-sm border border-neutral-200 dark:border-neutral-800 p-8 text-center text-neutral-500">
          <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2 text-neutral-900 dark:text-white" />
          <p className="text-xs">{isAr ? 'جاري تحميل الأقسام...' : 'Loading categories...'}</p>
        </div>
      )}

      {/* Main Categories Accordion Cards */}
      {!isLoading && (
        <div className="space-y-4">
          {mainCategories.map((mainCat, index) => {
            const isExpanded = expandedCatId === mainCat.id;
            const subCount = mainCat.subcategories?.length || 0;

            return (
              <div
                key={mainCat.id}
                className="bg-white dark:bg-[#1A1A1A] rounded-sm border border-neutral-200 dark:border-neutral-800 shadow-xs overflow-hidden transition-all"
              >
                {/* Main Category Header Row */}
                <div className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-neutral-50/50 dark:bg-neutral-900/30">
                  <div className="flex items-center gap-3 min-w-0">
                    {/* Order indicator */}
                    <div className="w-8 h-8 rounded-sm bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 font-bold text-xs flex items-center justify-center shrink-0">
                      #{mainCat.order || index + 1}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-base font-bold text-neutral-900 dark:text-white truncate">
                          {mainCat.name?.[locale] || mainCat.name?.ar}
                        </h2>
                        {(isAr ? mainCat.name?.en : mainCat.name?.ar) && (
                          <span className="text-xs text-neutral-400 font-mono">
                            ({isAr ? mainCat.name?.en : mainCat.name?.ar})
                          </span>
                        )}
                        {(mainCat.badge?.[locale] || mainCat.badge?.ar) && (
                          <span className="px-2 py-0.5 rounded-xs bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[10px] font-bold border border-amber-500/30">
                            {mainCat.badge?.[locale] || mainCat.badge?.ar}
                          </span>
                        )}
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-xs ${
                            mainCat.isVisible
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                              : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-500'
                          }`}
                        >
                          {mainCat.isVisible
                            ? isAr
                              ? 'ظاهر بالمتجر'
                              : 'Visible'
                            : isAr
                            ? 'مخفي'
                            : 'Hidden'}
                        </span>
                      </div>
                      {(mainCat.description?.[locale] || mainCat.description?.ar) && (
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 line-clamp-1">
                          {mainCat.description?.[locale] || mainCat.description?.ar}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Actions for Main Category */}
                  <div className="flex items-center gap-2 self-end md:self-center shrink-0">
                    {/* Reorder Buttons: Move Up & Move Down */}
                    <div className="flex items-center border border-neutral-200 dark:border-neutral-700 rounded-sm overflow-hidden bg-white dark:bg-neutral-800">
                      <button
                        type="button"
                        onClick={() => moveMainCat(index, 'up')}
                        disabled={index === 0 || isSaving}
                        className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-700 disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer"
                        title={isAr ? 'تقديم الترتيب' : 'Move Up'}
                      >
                        <ChevronUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveMainCat(index, 'down')}
                        disabled={index === mainCategories.length - 1 || isSaving}
                        className="p-1.5 border-s border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-700 disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer"
                        title={isAr ? 'تأخير الترتيب' : 'Move Down'}
                      >
                        <ChevronDown className="h-4 w-4" />
                      </button>
                    </div>

                    {/* Visibility Toggle */}
                    <button
                      type="button"
                      onClick={() => toggleMainCatVisibility(mainCat.id)}
                      className={`p-2 rounded-sm border transition-colors cursor-pointer ${
                        mainCat.isVisible
                          ? 'border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                          : 'border-red-200 bg-red-50 text-red-600 dark:border-red-900/40 dark:bg-red-950/20'
                      }`}
                      title={mainCat.isVisible ? (isAr ? 'إخفاء القسم' : 'Hide') : (isAr ? 'إظهار القسم' : 'Show')}
                    >
                      {mainCat.isVisible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                    </button>

                    {/* Edit Main Cat */}
                    <button
                      type="button"
                      onClick={() => openEditMainCatModal(mainCat)}
                      className="p-2 rounded-sm border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300 transition-colors cursor-pointer"
                      title={isAr ? 'تعديل بيانات القسم' : 'Edit Main Category'}
                    >
                      <Edit2 className="h-4 w-4" />
                    </button>

                    {/* Delete Main Cat */}
                    <button
                      type="button"
                      onClick={() => deleteMainCat(mainCat.id)}
                      className="p-2 rounded-sm border border-neutral-200 dark:border-neutral-700 hover:bg-red-50 dark:hover:bg-red-950/30 text-neutral-400 hover:text-red-600 transition-colors cursor-pointer"
                      title={isAr ? 'حذف القسم' : 'Delete Main Category'}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>

                    {/* Accordion Expand/Collapse */}
                    <button
                      type="button"
                      onClick={() => setExpandedCatId(isExpanded ? null : mainCat.id)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-xs font-bold hover:bg-neutral-800 dark:hover:bg-neutral-100 transition-all cursor-pointer"
                    >
                      <Layers className="h-3.5 w-3.5" />
                      <span>
                        {subCount} {isAr ? 'أقسام فرعية' : 'Subcategories'}
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Subcategories Container (Nested Under Main Category) */}
                {isExpanded && (
                  <div className="p-4 sm:p-6 border-t border-neutral-200 dark:border-neutral-800 space-y-4 animate-in fade-in duration-150">
                    <div className="flex items-center justify-between pb-3 border-b border-neutral-100 dark:border-neutral-800">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200">
                          {isAr ? 'الأقسام الفرعية التابعة لقسم:' : 'Subcategories of:'}{' '}
                          <strong className="text-black dark:text-white">
                            {mainCat.name?.[locale] || mainCat.name?.ar}
                          </strong>
                        </span>
                        <span className="text-[11px] text-neutral-400">
                          {isAr
                            ? '(تظهر في القائمة المنسدلة في الهيدر والفلترة)'
                            : '(Displayed in header dropdown and store filters)'}
                        </span>
                      </div>

                      <Button
                        size="sm"
                        onClick={() => openAddSubModal(mainCat.id)}
                        leftIcon={<Plus className="h-3.5 w-3.5" />}
                        className="text-xs"
                      >
                        {isAr ? 'إضافة قسم فرعي' : 'Add Subcategory'}
                      </Button>
                    </div>

                    {/* Subcategories List */}
                    {subCount > 0 ? (
                      <div className="divide-y divide-neutral-100 dark:divide-neutral-800 border border-neutral-200 dark:border-neutral-800 rounded-sm">
                        {mainCat.subcategories!.map((sub, sIdx) => (
                          <div
                            key={sub.id}
                            className="p-3 sm:px-4 flex items-center justify-between gap-3 hover:bg-neutral-50 dark:hover:bg-neutral-900/50 transition-colors"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="text-xs font-bold text-neutral-400 font-mono w-5">
                                {sIdx + 1}.
                              </span>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-bold text-neutral-900 dark:text-white">
                                    {sub.name?.[locale] || sub.name?.ar}
                                  </span>
                                  {(isAr ? sub.name?.en : sub.name?.ar) && (
                                    <span className="text-[11px] text-neutral-400 font-mono">
                                      ({isAr ? sub.name?.en : sub.name?.ar})
                                    </span>
                                  )}
                                </div>
                                <span className="text-[10px] text-neutral-400 font-mono block">
                                  slug: {sub.slug}
                                </span>
                              </div>
                            </div>

                            {/* Subcategory actions */}
                            <div className="flex items-center gap-1.5 shrink-0">
                              {/* Reorder subcategory */}
                              <div className="flex items-center border border-neutral-200 dark:border-neutral-700 rounded-xs overflow-hidden">
                                <button
                                  type="button"
                                  onClick={() => moveSubCat(mainCat.id, sIdx, 'up')}
                                  disabled={sIdx === 0 || isSaving}
                                  className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-20 cursor-pointer"
                                  title={isAr ? 'تقديم' : 'Move Up'}
                                >
                                  <ChevronUp className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => moveSubCat(mainCat.id, sIdx, 'down')}
                                  disabled={sIdx === subCount - 1 || isSaving}
                                  className="p-1 border-s border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-20 cursor-pointer"
                                  title={isAr ? 'تأخير' : 'Move Down'}
                                >
                                  <ChevronDown className="h-3 w-3" />
                                </button>
                              </div>

                              {/* Toggle visibility */}
                              <button
                                type="button"
                                onClick={() => toggleSubVisibility(mainCat.id, sub.id)}
                                className={`p-1.5 rounded-xs border text-xs cursor-pointer ${
                                  sub.isVisible
                                    ? 'border-neutral-200 text-neutral-600 dark:border-neutral-700 dark:text-neutral-300'
                                    : 'border-red-200 text-red-600 bg-red-50 dark:bg-red-950/20'
                                }`}
                                title={sub.isVisible ? (isAr ? 'إخفاء' : 'Hide') : (isAr ? 'إظهار' : 'Show')}
                              >
                                {sub.isVisible ? (
                                  <Eye className="h-3.5 w-3.5" />
                                ) : (
                                  <EyeOff className="h-3.5 w-3.5" />
                                )}
                              </button>

                              {/* Edit */}
                              <button
                                type="button"
                                onClick={() => openEditSubModal(mainCat.id, sub)}
                                className="p-1.5 rounded-xs border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-300 cursor-pointer"
                                title={isAr ? 'تعديل' : 'Edit'}
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </button>

                              {/* Delete */}
                              <button
                                type="button"
                                onClick={() => deleteSubCat(mainCat.id, sub.id)}
                                className="p-1.5 rounded-xs border border-neutral-200 dark:border-neutral-700 hover:bg-red-50 text-neutral-400 hover:text-red-600 cursor-pointer"
                                title={isAr ? 'حذف' : 'Delete'}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="p-6 rounded-sm border border-dashed border-neutral-200 dark:border-neutral-800 text-center">
                        <FolderPlus className="h-6 w-6 text-neutral-400 mx-auto mb-2" />
                        <p className="text-xs text-neutral-500 dark:text-neutral-400">
                          {isAr
                            ? 'لا توجد أقسام فرعية داخل هذا القسم بعد.'
                            : 'No subcategories registered inside this section yet.'}
                        </p>
                        <button
                          type="button"
                          onClick={() => openAddSubModal(mainCat.id)}
                          className="mt-2 text-xs font-bold text-neutral-900 dark:text-white underline cursor-pointer"
                        >
                          {isAr ? 'أضف أول قسم فرعي الآن' : 'Add First Subcategory'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* MODAL 1: ADD / EDIT MAIN CATEGORY */}
      {showMainCatModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#1A1A1A] w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-sm border border-neutral-200 dark:border-neutral-800 p-5 sm:p-6 space-y-4 shadow-2xl animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100 dark:border-neutral-800">
              <h2 className="text-base font-bold text-neutral-900 dark:text-white">
                {editingMainCat
                  ? isAr
                    ? 'تعديل القسم الرئيسي'
                    : 'Edit Main Category'
                  : isAr
                  ? 'إضافة قسم رئيسي جديد'
                  : 'New Main Category'}
              </h2>
              <button
                type="button"
                onClick={() => setShowMainCatModal(false)}
                className="p-1 rounded text-neutral-400 hover:text-black dark:hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMainCat} className="space-y-4">
              {/* Arabic Name */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-neutral-900 dark:text-white">
                    {isAr ? 'اسم القسم بالعربية *' : 'Category Name (AR) *'}
                  </label>
                  <button
                    type="button"
                    onClick={handleAutoTranslateMain}
                    disabled={isTranslatingMain || !mainNameAr.trim()}
                    className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-40"
                  >
                    <Globe className="h-3 w-3" />
                    <span>
                      {isTranslatingMain
                        ? isAr
                          ? 'جاري الترجمة...'
                          : 'Translating...'
                        : isAr
                        ? 'ترجمة تلقائية'
                        : 'Auto-Translate'}
                    </span>
                  </button>
                </div>
                <Input
                  value={mainNameAr}
                  onChange={(e) => setMainNameAr(e.target.value)}
                  placeholder={isAr ? 'مثال: هدايا المناسبات الخاصة' : 'e.g. Special Occasion Gifts'}
                  required
                />
              </div>

              {/* English Name (Auto Translated) */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-neutral-900 dark:text-white">
                  {isAr ? 'اسم القسم بالإنجليزية (تلقائي)' : 'English Name'}
                </label>
                <Input
                  value={mainNameEn}
                  onChange={(e) => setMainNameEn(e.target.value)}
                  placeholder="e.g. Special Occasion Gifts"
                />
              </div>

              {/* Slug */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-neutral-900 dark:text-white">
                  {isAr ? 'الرابط المختصر (Slug بالإنجليزية)' : 'URL Slug'}
                </label>
                <Input
                  value={mainSlug}
                  onChange={(e) => setMainSlug(e.target.value)}
                  placeholder="e.g. special-occasion-gifts"
                />
                <p className="text-[10px] text-neutral-400">
                  {isAr ? 'يحدد مسار صفحة القسم في المتجر مثل /special-gifts' : 'Defines URL slug'}
                </p>
              </div>

              {/* Description */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-neutral-900 dark:text-white">
                  {isAr ? 'وصف مختصر للقسم (اختياري)' : 'Description (Optional)'}
                </label>
                <Textarea
                  value={mainDescAr}
                  onChange={(e) => setMainDescAr(e.target.value)}
                  placeholder={isAr ? 'وصف تسويقي يظهر في بطاقات الأقسام بالصفحة الرئيسية' : 'Short description'}
                  rows={2}
                />
              </div>

              {/* Badge */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-neutral-900 dark:text-white">
                  {isAr ? 'شارة ترويجية مميزة (اختياري)' : 'Promo Badge (Optional)'}
                </label>
                <Input
                  value={mainBadgeAr}
                  onChange={(e) => setMainBadgeAr(e.target.value)}
                  placeholder={isAr ? 'مثال: الأكثر طلباً أو جديد' : 'e.g. Best Seller'}
                />
              </div>

              {/* Cover Image for Homepage Shortcut Card */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-neutral-900 dark:text-white block">
                  {isAr ? 'صورة غلاف القسم (تظهر في كروت اختصارات الصفحة الرئيسية)' : 'Category Cover Image'}
                </label>
                {mainImageUrl && (
                  <div className="flex items-center gap-3 p-2 rounded-sm border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900">
                    <div className="relative w-14 h-14 rounded-xs overflow-hidden shrink-0 border border-neutral-200 dark:border-neutral-700">
                      <Image src={mainImageUrl} alt={mainNameAr || 'Category'} fill className="object-cover" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        {isAr ? 'تم اختيار صورة الغلاف' : 'Cover image selected'}
                      </p>
                      <p className="text-[11px] text-neutral-500 truncate">{mainImageUrl}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMainImageUrl('')}
                      className="text-xs font-bold text-red-500 hover:underline px-2 cursor-pointer"
                    >
                      {isAr ? 'حذف' : 'Remove'}
                    </button>
                  </div>
                )}
                <ImageKitUploader
                  folder="/givora/categories"
                  accept="image/*"
                  maxDimension={1000}
                  compact
                  onUploadSuccess={(item) => setMainImageUrl(item.url)}
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-neutral-100 dark:border-neutral-800">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowMainCatModal(false)}
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </Button>
                <Button type="submit" isLoading={isSaving}>
                  {editingMainCat
                    ? isAr
                      ? 'حفظ التعديلات'
                      : 'Update'
                    : isAr
                    ? 'إضافة القسم'
                    : 'Create'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: ADD / EDIT SUBCATEGORY */}
      {showSubModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#1A1A1A] w-full max-w-md rounded-sm border border-neutral-200 dark:border-neutral-800 p-6 space-y-4 shadow-2xl animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100 dark:border-neutral-800">
              <h2 className="text-base font-bold text-neutral-900 dark:text-white">
                {editingSub
                  ? isAr
                    ? 'تعديل القسم الفرعي'
                    : 'Edit Subcategory'
                  : isAr
                  ? 'إضافة قسم فرعي جديد'
                  : 'Add Subcategory'}
              </h2>
              <button
                type="button"
                onClick={() => setShowSubModal(false)}
                className="p-1 rounded text-neutral-400 hover:text-black dark:hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSubCat} className="space-y-4">
              {/* Arabic Name */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-neutral-900 dark:text-white">
                    {isAr ? 'اسم القسم الفرعي بالعربية *' : 'Subcategory Name (AR) *'}
                  </label>
                  <button
                    type="button"
                    onClick={handleAutoTranslateSub}
                    disabled={isTranslatingSub || !subNameAr.trim()}
                    className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-40"
                  >
                    <Globe className="h-3 w-3" />
                    <span>
                      {isTranslatingSub
                        ? isAr
                          ? 'جاري الترجمة...'
                          : 'Translating...'
                        : isAr
                        ? 'ترجمة تلقائية'
                        : 'Auto-Translate'}
                    </span>
                  </button>
                </div>
                <Input
                  value={subNameAr}
                  onChange={(e) => setSubNameAr(e.target.value)}
                  placeholder={isAr ? 'مثال: سلاسل بالاسم' : 'e.g. Custom Necklaces'}
                  required
                />
              </div>

              {/* English Name */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-neutral-900 dark:text-white">
                  {isAr ? 'اسم القسم الفرعي بالإنجليزية (تلقائي)' : 'English Name'}
                </label>
                <Input
                  value={subNameEn}
                  onChange={(e) => setSubNameEn(e.target.value)}
                  placeholder="e.g. Custom Necklaces"
                />
              </div>

              {/* Slug */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-neutral-900 dark:text-white">
                  {isAr ? 'الرابط المختصر (Slug بالإنجليزية)' : 'URL Slug'}
                </label>
                <Input
                  value={subSlug}
                  onChange={(e) => setSubSlug(e.target.value)}
                  placeholder="e.g. custom-necklaces"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-neutral-100 dark:border-neutral-800">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowSubModal(false)}
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </Button>
                <Button type="submit" isLoading={isSaving}>
                  {editingSub
                    ? isAr
                      ? 'حفظ التعديلات'
                      : 'Update'
                    : isAr
                    ? 'إضافة القسم الفرعي'
                    : 'Add'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
