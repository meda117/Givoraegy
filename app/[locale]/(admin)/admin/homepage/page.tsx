'use client';
import { useState, useEffect } from 'react';
import Image from 'next/image';
import {
  MoveUp,
  MoveDown,
  Edit,
  Check,
  Plus,
  Trash2,
  Image as ImageIcon,
  Layout,
  Bell,
  Search,
  ShoppingBag,
  X,
} from 'lucide-react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db, adminClientDb, adminAuth } from '@/lib/firebase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ImageKitUploader } from '@/components/admin/media/imagekit-uploader';
import type { Locale } from '@/types';
import { DEFAULT_HERO_SLIDES, type HeroSlide } from '@/components/store/home/hero-banner';
import type { AnnouncementBarConfig } from '@/components/store/layout/announcement-bar';

const DEFAULT_ANNOUNCEMENT: AnnouncementBarConfig = {
  isVisible: true,
  mode: 'countdown',
  boldText: { ar: 'عروض الموسم الحصرية', en: 'Season Special Offer' },
  subText: {
    ar: 'شحن مجاني لكافة محافظات مصر للطلبات فوق 1000 ج.م',
    en: 'Free shipping across Egypt on orders over 1000 EGP',
  },
  badge: { ar: 'لفترة محدودة', en: 'Limited Time' },
  link: '/trending-gifts',
  countdownEndDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16),
  messages: [
    { ar: 'شحن مجاني وتوصيل سريع لكافة محافظات ومراكز مصر', en: 'Free shipping & fast delivery across all Egypt' },
    { ar: 'تشكيلة واسعة ومتجددة من أجدد المنتجات التريندي وبوكسات الهدايا', en: 'Curated trendy products & gift boxes' },
    { ar: 'معاينة عند الاستلام وضمان استبدال فوري', en: 'Inspection on delivery & exchange guarantee' },
  ],
};

export default function AdminHomepageManagement() {
  const isAr = true;
  const locale: Locale = 'ar';

  const [activeTab, setActiveTab] = useState<'hero' | 'announcement' | 'sections'>('hero');
  const [isSaving, setIsSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  // 1. Hero Slides State
  const [slides, setSlides] = useState<HeroSlide[]>(DEFAULT_HERO_SLIDES);
  const [editingSlide, setEditingSlide] = useState<HeroSlide | null>(null);
  const [showSlideModal, setShowSlideModal] = useState(false);

  // 2. Announcement Bar State
  const [announcement, setAnnouncement] = useState<AnnouncementBarConfig>(DEFAULT_ANNOUNCEMENT);

  // 3. Sections Ordering State
  const [sections, setSections] = useState([
    { id: 'announcement', name: { ar: 'شريط الإعلانات العلوي وعداد العروض', en: 'Announcement Bar' }, isVisible: true, order: 1 },
    { id: 'hero', name: { ar: 'بنارات الصفحة الرئيسية بعرض الشاشة', en: 'Full-Width Hero Banners' }, isVisible: true, order: 2 },
    { id: 'categories', name: { ar: 'اختصارات الأقسام الرئيسية', en: 'Main Categories Shortcuts' }, isVisible: true, order: 3 },
    { id: 'showcases', name: { ar: 'معارض المنتجات حسب الأقسام', en: 'Category Product Showcases' }, isVisible: true, order: 4 },
    { id: 'reviews', name: { ar: 'قسم آراء عملائنا (التقييمات المعتمدة)', en: 'Customer Reviews' }, isVisible: true, order: 5 },
  ]);

  useEffect(() => {
    getDoc(doc(db, 'website_settings', 'hero_carousel')).then((snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (Array.isArray(data.slides) && data.slides.length > 0) {
          setSlides(data.slides);
        }
      }
    });

    getDoc(doc(db, 'website_settings', 'announcement_bar')).then((snap) => {
      if (snap.exists()) {
        setAnnouncement((prev) => ({ ...prev, ...(snap.data() as any) }));
      }
    });
  }, []);

  const getWriteDb = () => (adminAuth.currentUser ? adminClientDb : db);

  const stripUndefinedDeep = <T,>(value: T): T => {
    if (Array.isArray(value)) {
      return value.filter((v) => v !== undefined).map((v) => stripUndefinedDeep(v)) as unknown as T;
    }
    if (value && typeof value === 'object') {
      const out: Record<string, any> = {};
      for (const [k, v] of Object.entries(value as Record<string, any>)) {
        if (v !== undefined) out[k] = stripUndefinedDeep(v);
      }
      return out as T;
    }
    return value;
  };

  const handleSaveHeroSlides = async (slidesList: HeroSlide[]) => {
    setIsSaving(true);
    try {
      const cleanSlides = stripUndefinedDeep(slidesList);
      await setDoc(
        doc(getWriteDb(), 'website_settings', 'hero_carousel'),
        {
          slides: cleanSlides,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      setSlides(cleanSlides);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 2500);
    } catch (err) {
      console.error('Failed to save hero slides:', err);
      alert('حصل خطأ أثناء حفظ البانرات. تأكد من تسجيل الدخول كأدمن وجرب تاني.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveAnnouncement = async () => {
    setIsSaving(true);
    try {
      await setDoc(
        doc(getWriteDb(), 'website_settings', 'announcement_bar'),
        stripUndefinedDeep({
          ...announcement,
          updatedAt: new Date().toISOString(),
        }),
        { merge: true }
      );
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 2500);
    } catch (err) {
      console.error('Failed to save announcement bar config:', err);
      alert('حصل خطأ أثناء حفظ الشريط الإعلاني.');
    } finally {
      setIsSaving(false);
    }
  };

  const moveSlide = (index: number, direction: 'up' | 'down') => {
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= slides.length) return;
    const copy = [...slides];
    const temp = copy[index];
    copy[index] = copy[target];
    copy[target] = temp;
    handleSaveHeroSlides(copy);
  };

  const deleteSlide = (id: string) => {
    if (!confirm('هل أنت متأكد من حذف هذا البانر؟')) return;
    const filtered = slides.filter((s) => s.id !== id);
    handleSaveHeroSlides(filtered);
  };

  const handleOpenAddSlide = () => {
    setEditingSlide({
      id: `slide_${Date.now()}`,
      badge: { ar: 'تشكيلة جديدة', en: 'New Collection' },
      title: { ar: 'اكتب الجملة الرئيسية للبانر هنا', en: 'Hero Banner Headline' },
      subtitle: { ar: 'جملة تعريفية قصيرة وجذابة تظهر تحت العنوان فوق البانر.', en: 'Short subtitle displayed over the banner.' },
      desktopImage: '',
      mobileImage: '',
      primaryCtaText: { ar: 'اطلب دلوقتي', en: 'Order Now' },
      primaryCtaLink: '#main-categories',
      secondaryCtaText: { ar: 'ابحث عن منتج', en: 'Search Product' },
      secondaryCtaLink: '/search',
    });
    setShowSlideModal(true);
  };

  const handleSaveModalSlide = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSlide) return;
    if (!editingSlide.desktopImage?.trim()) {
      alert('من فضلك ارفع صورة للبانر أو ضع رابط الصورة الأول');
      return;
    }

    const normalized: HeroSlide = {
      ...editingSlide,
      badge: editingSlide.badge || { ar: '', en: '' },
      subtitle: editingSlide.subtitle || { ar: '', en: '' },
      primaryCtaText: editingSlide.primaryCtaText?.ar
        ? editingSlide.primaryCtaText
        : { ar: 'اطلب دلوقتي', en: 'Order Now' },
      primaryCtaLink: editingSlide.primaryCtaLink?.trim() || '#main-categories',
      secondaryCtaText: editingSlide.secondaryCtaText?.ar
        ? editingSlide.secondaryCtaText
        : { ar: 'ابحث عن منتج', en: 'Search Product' },
      secondaryCtaLink: editingSlide.secondaryCtaLink?.trim() || '/search',
    };

    const exists = slides.some((s) => s.id === normalized.id);
    const updated = exists
      ? slides.map((s) => (s.id === normalized.id ? normalized : s))
      : [...slides, normalized];

    handleSaveHeroSlides(updated);
    setShowSlideModal(false);
    setEditingSlide(null);
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-4 border-b border-[var(--border-color)]">
        <div>
          <h1 className="text-xl sm:text-3xl font-bold text-[var(--text-main)]">
            إدارة الصفحة الرئيسية والبنارات
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
            تحكم في بنارات العرض الكامل المتحركة، الجمل اللي بتظهر فوق كل بانر، وشريط الإعلانات العلوي
          </p>
        </div>

        {savedSuccess && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 text-xs font-bold animate-in fade-in">
            <Check className="h-4 w-4" />
            <span>تم الحفظ وتحديث المتجر بنجاح</span>
          </span>
        )}
      </div>

      {/* Responsive Scrollable Tabs */}
      <div className="flex items-center gap-1 sm:gap-2 border-b border-[var(--border-color)] overflow-x-auto scrollbar-hide">
        <button
          type="button"
          onClick={() => setActiveTab('hero')}
          className={`px-3 sm:px-4 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0 ${
            activeTab === 'hero'
              ? 'border-black text-black dark:border-white dark:text-white'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-main)]'
          }`}
        >
          <ImageIcon className="h-4 w-4" />
          <span>بنارات الواجهة الرئيسية</span>
          <span className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--bg-secondary)] font-mono">
            {slides.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('announcement')}
          className={`px-3 sm:px-4 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0 ${
            activeTab === 'announcement'
              ? 'border-black text-black dark:border-white dark:text-white'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-main)]'
          }`}
        >
          <Bell className="h-4 w-4" />
          <span>الشريط الإعلاني</span>
          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
              announcement.isVisible ? 'bg-emerald-100 text-emerald-800' : 'bg-neutral-200 text-neutral-600'
            }`}
          >
            {announcement.isVisible ? 'مفعل' : 'معطل'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('sections')}
          className={`px-3 sm:px-4 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0 ${
            activeTab === 'sections'
              ? 'border-black text-black dark:border-white dark:text-white'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-main)]'
          }`}
        >
          <Layout className="h-4 w-4" />
          <span>ترتيب الأقسام</span>
        </button>
      </div>

      {/* TAB 1: FULL-WIDTH HERO BANNERS MANAGEMENT */}
      {activeTab === 'hero' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border-color)]">
            <div>
              <h2 className="text-base font-bold text-[var(--text-main)]">
                بنارات الواجهة الرئيسية (عرض الشاشة الكامل)
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                البانرات بتتقلب تلقائياً كل 5 ثواني وعليها الجمل والأزرار في المنتصف — ارفع صور بالعرض (أو صورة مخصصة للموبايل) واكتب الجمل اللي تحبها على كل بانر.
              </p>
            </div>

            <Button
              size="sm"
              onClick={handleOpenAddSlide}
              leftIcon={<Plus className="h-4 w-4" />}
              className="font-bold text-xs shrink-0 self-start sm:self-auto"
            >
              إضافة بانر جديد
            </Button>
          </div>

          {/* Slides List */}
          <div className="space-y-4">
            {slides.map((slide, index) => (
              <div
                key={slide.id || index}
                className="p-4 sm:p-5 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4"
              >
                {/* Live Mini Banner Thumbnail */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 min-w-0 flex-1">
                  <div className="w-full sm:w-44 h-28 sm:h-24 rounded-xs bg-neutral-900 border border-[var(--border-color)] overflow-hidden relative flex-shrink-0">
                    {slide.desktopImage ? (
                      <>
                        <Image src={slide.desktopImage} alt={slide.title.ar} fill className="object-cover" />
                        <div className="absolute inset-0 bg-black/45 flex flex-col items-center justify-center p-2 text-center">
                          <span className="text-[10px] font-extrabold text-white line-clamp-2 leading-tight">
                            {slide.title.ar}
                          </span>
                        </div>
                      </>
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-neutral-400 text-xs">
                        بدون صورة
                      </div>
                    )}
                    <span className="absolute top-1.5 start-1.5 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px] font-mono font-bold">
                      #{index + 1}
                    </span>
                  </div>

                  <div className="space-y-1 min-w-0 flex-1">
                    {slide.badge?.ar && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-secondary)] inline-block">
                        {slide.badge.ar}
                      </span>
                    )}
                    <h3 className="text-sm font-bold text-[var(--text-main)] line-clamp-1">
                      {slide.title.ar}
                    </h3>
                    {slide.subtitle?.ar && (
                      <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                        {slide.subtitle.ar}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-[var(--text-secondary)]">
                      <span className="px-2 py-0.5 rounded bg-[var(--bg-secondary)] font-semibold">
                        الزر 1: {slide.primaryCtaText?.ar || 'اطلب دلوقتي'} ({slide.primaryCtaLink || '#main-categories'})
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[var(--bg-secondary)] font-semibold">
                        الزر 2: {slide.secondaryCtaText?.ar || 'ابحث عن منتج'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Actions & Ordering */}
                <div className="flex items-center justify-end gap-2 flex-shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-[var(--border-color)]">
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => moveSlide(index, 'up')}
                    className="p-2 rounded border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] disabled:opacity-30 cursor-pointer"
                    title="تحريك لأعلى"
                  >
                    <MoveUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={index === slides.length - 1}
                    onClick={() => moveSlide(index, 'down')}
                    className="p-2 rounded border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] disabled:opacity-30 cursor-pointer"
                    title="تحريك لأسفل"
                  >
                    <MoveDown className="h-4 w-4" />
                  </button>

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditingSlide({
                        ...slide,
                        badge: slide.badge || { ar: '', en: '' },
                        subtitle: slide.subtitle || { ar: '', en: '' },
                        primaryCtaText: slide.primaryCtaText || { ar: 'اطلب دلوقتي', en: 'Order Now' },
                        primaryCtaLink: slide.primaryCtaLink || '#main-categories',
                        secondaryCtaText: slide.secondaryCtaText || { ar: 'ابحث عن منتج', en: 'Search Product' },
                        secondaryCtaLink: slide.secondaryCtaLink || '/search',
                      });
                      setShowSlideModal(true);
                    }}
                    leftIcon={<Edit className="h-3.5 w-3.5" />}
                    className="text-xs"
                  >
                    تعديل
                  </Button>

                  <button
                    type="button"
                    onClick={() => deleteSlide(slide.id)}
                    className="p-2 text-[var(--text-secondary)] hover:text-red-500 rounded cursor-pointer"
                    title="حذف البانر"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Modal for Add / Edit Banner */}
          {showSlideModal && editingSlide && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
              <div className="bg-[var(--card-bg)] w-full max-w-2xl rounded-sm border border-[var(--border-color)] p-4 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto space-y-5">
                <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
                  <h3 className="text-base font-bold text-[var(--text-main)]">
                    تخصيص البانر والنصوص اللي فوقه
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowSlideModal(false)}
                    className="p-1 text-[var(--text-secondary)] hover:text-[var(--text-main)] cursor-pointer"
                    aria-label="إغلاق"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                {/* Live Banner Preview */}
                <div className="relative w-full h-48 sm:h-56 rounded-sm overflow-hidden bg-neutral-900 border border-[var(--border-color)]">
                  {editingSlide.desktopImage ? (
                    <Image
                      src={editingSlide.desktopImage}
                      alt="Preview"
                      fill
                      className="object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-neutral-500 text-xs">
                      ارفع صورة البانر لمعاينة الشكل الحقيقي
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/45 to-black/75 flex flex-col items-center justify-center text-center p-4 space-y-2">
                    {editingSlide.badge?.ar && (
                      <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/25 text-[10px] font-bold text-white">
                        {editingSlide.badge.ar}
                      </span>
                    )}
                    <h4 className="text-base sm:text-xl font-extrabold text-white leading-snug max-w-md line-clamp-2">
                      {editingSlide.title.ar || 'عنوان البانر الرئيسي'}
                    </h4>
                    {editingSlide.subtitle?.ar && (
                      <p className="text-[11px] text-white/85 max-w-sm line-clamp-2">
                        {editingSlide.subtitle.ar}
                      </p>
                    )}
                    <div className="flex items-center gap-2 pt-1">
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-xs bg-white text-black text-[11px] font-extrabold">
                        <ShoppingBag className="h-3 w-3" />
                        {editingSlide.primaryCtaText?.ar || 'اطلب دلوقتي'}
                      </span>
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-xs bg-white/15 border border-white/40 text-white text-[11px] font-bold">
                        <Search className="h-3 w-3" />
                        {editingSlide.secondaryCtaText?.ar || 'ابحث عن منتج'}
                      </span>
                    </div>
                  </div>
                </div>

                <form onSubmit={handleSaveModalSlide} className="space-y-4">
                  {/* Direct Fast Image Upload for Desktop Banner */}
                  <div className="space-y-2">
                    <ImageKitUploader
                      label="صورة البانر الرئيسية (ارفع صورة بعرض الشاشة — ضغط ورفع فوري) *"
                      folder="/givora/banners"
                      accept="image/*"
                      maxDimension={1920}
                      compact
                      onUploadSuccess={(item) =>
                        setEditingSlide((prev) =>
                          prev ? { ...prev, desktopImage: item.url } : prev
                        )
                      }
                    />
                    <Input
                      label="أو الصق رابط الصورة مباشرة"
                      value={editingSlide.desktopImage || ''}
                      onChange={(e) =>
                        setEditingSlide({ ...editingSlide, desktopImage: e.target.value })
                      }
                      placeholder="https://ik.imagekit.io/..."
                      required
                    />
                  </div>

                  {/* Optional Separate Mobile Banner Image */}
                  <div className="space-y-2 p-3 rounded-sm bg-[var(--bg-secondary)]/50 border border-[var(--border-color)]">
                    <ImageKitUploader
                      label="صورة مخصصة للموبايل (اختياري — لو سبتها فاضية هتظهر نفس الصورة الأساسية)"
                      folder="/givora/banners/mobile"
                      accept="image/*"
                      maxDimension={1200}
                      compact
                      onUploadSuccess={(item) =>
                        setEditingSlide((prev) =>
                          prev ? { ...prev, mobileImage: item.url } : prev
                        )
                      }
                    />
                    {editingSlide.mobileImage && (
                      <div className="flex items-center justify-between text-xs pt-1">
                        <span className="text-emerald-600 dark:text-emerald-400 font-bold truncate max-w-[240px]">
                          تم إضافة صورة مخصصة للموبايل
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditingSlide({ ...editingSlide, mobileImage: '' })}
                          className="text-red-500 hover:underline font-bold cursor-pointer"
                        >
                          إزالة
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Text over banner */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <Input
                        label="الجملة الرئيسية فوق البانر (Headline) *"
                        value={editingSlide.title.ar}
                        onChange={(e) =>
                          setEditingSlide({
                            ...editingSlide,
                            title: { ar: e.target.value, en: editingSlide.title.en || e.target.value },
                          })
                        }
                        placeholder="مثال: كل اللي يعجبك ويكمّل ذوقك.. في مكان واحد"
                        required
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <Textarea
                        label="الجملة الفرعية تحت العنوان (Subtitle - اختياري)"
                        value={editingSlide.subtitle?.ar || ''}
                        onChange={(e) =>
                          setEditingSlide({
                            ...editingSlide,
                            subtitle: {
                              ar: e.target.value,
                              en: editingSlide.subtitle?.en || e.target.value,
                            },
                          })
                        }
                        rows={2}
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <Input
                        label="شارة صغيرة فوق العنوان (Badge - اختياري)"
                        value={editingSlide.badge?.ar || ''}
                        onChange={(e) =>
                          setEditingSlide({
                            ...editingSlide,
                            badge: {
                              ar: e.target.value,
                              en: editingSlide.badge?.en || e.target.value,
                            },
                          })
                        }
                        placeholder="مثال: تشكيلة 2026 الجديدة"
                      />
                    </div>

                    <Input
                      label="نص الزر الأساسي"
                      value={editingSlide.primaryCtaText?.ar || 'اطلب دلوقتي'}
                      onChange={(e) =>
                        setEditingSlide({
                          ...editingSlide,
                          primaryCtaText: { ar: e.target.value, en: 'Order Now' },
                        })
                      }
                    />
                    <Input
                      label="وجهة الزر الأساسي (#main-categories للأقسام)"
                      value={editingSlide.primaryCtaLink || '#main-categories'}
                      onChange={(e) =>
                        setEditingSlide({ ...editingSlide, primaryCtaLink: e.target.value })
                      }
                    />

                    <Input
                      label="نص الزر الثانوي"
                      value={editingSlide.secondaryCtaText?.ar || 'ابحث عن منتج'}
                      onChange={(e) =>
                        setEditingSlide({
                          ...editingSlide,
                          secondaryCtaText: { ar: e.target.value, en: 'Search Product' },
                        })
                      }
                    />
                    <Input
                      label="وجهة الزر الثانوي"
                      value={editingSlide.secondaryCtaLink || '/search'}
                      onChange={(e) =>
                        setEditingSlide({ ...editingSlide, secondaryCtaLink: e.target.value })
                      }
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-4 border-t border-[var(--border-color)]">
                    <Button type="button" variant="outline" onClick={() => setShowSlideModal(false)}>
                      إلغاء
                    </Button>
                    <Button type="submit" isLoading={isSaving} className="font-bold">
                      حفظ البانر وتحديث الموقع
                    </Button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ANNOUNCEMENT BAR & COUNTDOWN TIMER SETTINGS */}
      {activeTab === 'announcement' && (
        <div className="bg-[var(--card-bg)] p-4 sm:p-6 rounded-sm border border-[var(--border-color)] shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--border-color)]">
            <div>
              <h2 className="text-base font-bold text-[var(--text-main)]">
                إعدادات الشريط الإعلاني العلوي وعداد العروض
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                تحكم في ظهور الشريط ونمط العرض (ثابت، شريط متحرك، سلايدر، أو عداد عروض تنازلي)
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[var(--text-main)]">
                {announcement.isVisible ? 'الشريط ظاهر بالموقع' : 'الشريط مخفي'}
              </span>
              <button
                type="button"
                onClick={() => setAnnouncement({ ...announcement, isVisible: !announcement.isVisible })}
                className={`w-12 h-6 rounded-full transition-colors relative cursor-pointer ${
                  announcement.isVisible ? 'bg-black dark:bg-white' : 'bg-neutral-300 dark:bg-neutral-700'
                }`}
              >
                <div
                  className={`w-4 h-4 rounded-full bg-white dark:bg-black transition-transform absolute top-1 ${
                    announcement.isVisible ? 'start-7' : 'start-1'
                  }`}
                />
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold text-[var(--text-main)] block">
              نمط الشريط الإعلاني
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { id: 'countdown', label: 'عداد عروض تنازلي', desc: 'ساعات : دقائق : ثواني' },
                { id: 'fixed', label: 'شريط ثابت بولد', desc: 'جملة إعلانية بارزة' },
                { id: 'ticker', label: 'شريط متحرك (ماركي)', desc: 'نصوص تتحرك بنعومة' },
                { id: 'slider', label: 'سلايدر متقلب', desc: 'تبديل كل 4 ثواني' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setAnnouncement({ ...announcement, mode: m.id as any })}
                  className={`p-3 rounded-xs border text-start transition-all cursor-pointer ${
                    announcement.mode === m.id
                      ? 'border-black dark:border-white bg-[var(--bg-secondary)]'
                      : 'border-[var(--border-color)] bg-[var(--card-bg)] hover:border-neutral-400'
                  }`}
                >
                  <strong className="text-xs font-bold text-[var(--text-main)] block">{m.label}</strong>
                  <span className="text-[11px] text-[var(--text-secondary)]">{m.desc}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <Input
              label="النص العريض البولد (Bold Headline)"
              value={announcement.boldText.ar}
              onChange={(e) =>
                setAnnouncement({
                  ...announcement,
                  boldText: { ...announcement.boldText, ar: e.target.value },
                })
              }
              required
            />

            <Input
              label="شارة العرض (Badge)"
              value={announcement.badge?.ar || ''}
              onChange={(e) =>
                setAnnouncement({
                  ...announcement,
                  badge: { ar: e.target.value, en: e.target.value },
                })
              }
            />

            <div className="sm:col-span-2">
              <Input
                label="النص التفصيلي المصاحب"
                value={announcement.subText.ar}
                onChange={(e) =>
                  setAnnouncement({
                    ...announcement,
                    subText: { ...announcement.subText, ar: e.target.value },
                  })
                }
                required
              />
            </div>

            <Input
              label="رابط الزر / التوجيه"
              value={announcement.link || ''}
              onChange={(e) => setAnnouncement({ ...announcement, link: e.target.value })}
              placeholder="/trending-gifts"
            />

            {announcement.mode === 'countdown' && (
              <Input
                label="تاريخ ووقت انتهاء العرض"
                type="datetime-local"
                value={announcement.countdownEndDate || ''}
                onChange={(e) =>
                  setAnnouncement({ ...announcement, countdownEndDate: e.target.value })
                }
                required
              />
            )}
          </div>

          <div className="p-4 rounded-xs border border-[var(--border-color)] bg-[var(--bg-secondary)] space-y-2">
            <span className="text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider block">
              معاينة حية كما ستظهر للزوار في قمة الموقع:
            </span>
            <div className="bg-neutral-950 text-white p-2.5 rounded-xs text-xs font-bold flex flex-wrap items-center justify-center gap-2 text-center">
              {announcement.badge?.ar && (
                <span className="bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded-full text-[10px]">
                  {announcement.badge.ar}
                </span>
              )}
              <span className="font-extrabold">{announcement.boldText.ar}:</span>
              <span className="text-neutral-300 font-normal">{announcement.subText.ar}</span>
              {announcement.mode === 'countdown' && (
                <span className="bg-neutral-900 border border-neutral-800 px-2 py-0.5 text-amber-300 rounded font-mono">
                  23:59:59
                </span>
              )}
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <Button
              type="button"
              onClick={handleSaveAnnouncement}
              isLoading={isSaving}
              size="lg"
              className="font-bold px-8 w-full sm:w-auto"
              rightIcon={<Check className="h-4 w-4" />}
            >
              حفظ إعدادات الشريط الإعلاني
            </Button>
          </div>
        </div>
      )}

      {/* TAB 3: SECTIONS ORDER & VISIBILITY */}
      {activeTab === 'sections' && (
        <div className="bg-[var(--card-bg)] p-4 sm:p-6 rounded-sm border border-[var(--border-color)] shadow-xs space-y-4">
          <div className="pb-3 border-b border-[var(--border-color)]">
            <h2 className="text-base font-bold text-[var(--text-main)]">
              ترتيب وتفعيل أقسام الصفحة الرئيسية
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              تحكم في إظهار أو إخفاء أي قسم أو إعادة ترتيب تسلسله بالصفحة الرئيسية
            </p>
          </div>

          <div className="space-y-3">
            {sections.map((section, idx) => (
              <div
                key={section.id}
                className="p-3.5 rounded-sm border border-[var(--border-color)] bg-[var(--bg-secondary)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3">
                  <span className="w-6 h-6 rounded-full bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 flex items-center justify-center text-xs font-bold shrink-0">
                    {idx + 1}
                  </span>
                  <span className="text-sm font-bold text-[var(--text-main)]">
                    {section.name.ar}
                  </span>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-auto">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => {
                      const copy = [...sections];
                      const temp = copy[idx];
                      copy[idx] = copy[idx - 1];
                      copy[idx - 1] = temp;
                      setSections(copy);
                    }}
                    className="p-1.5 rounded border border-[var(--border-color)] hover:bg-[var(--card-bg)] disabled:opacity-30"
                  >
                    <MoveUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === sections.length - 1}
                    onClick={() => {
                      const copy = [...sections];
                      const temp = copy[idx];
                      copy[idx] = copy[idx + 1];
                      copy[idx + 1] = temp;
                      setSections(copy);
                    }}
                    className="p-1.5 rounded border border-[var(--border-color)] hover:bg-[var(--card-bg)] disabled:opacity-30"
                  >
                    <MoveDown className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const next = sections.map((s, i) =>
                        i === idx ? { ...s, isVisible: !s.isVisible } : s
                      );
                      setSections(next);
                    }}
                    className={`px-3 py-1 rounded-xs text-xs font-bold border transition-all ${
                      section.isVisible
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : 'bg-neutral-100 text-neutral-500 border-neutral-300 dark:bg-neutral-800'
                    }`}
                  >
                    {section.isVisible ? 'ظاهر' : 'مخفي'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
