'use client';
import { useState, useEffect } from 'react';
import Image from 'next/image';
import { useLocale } from 'next-intl';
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
  Languages,
} from 'lucide-react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db, adminClientDb, adminAuth } from '@/lib/firebase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ImageKitUploader } from '@/components/admin/media/imagekit-uploader';
import type { Locale } from '@/types';
import { DEFAULT_HERO_SLIDES, type HeroSlide } from '@/components/store/home/hero-banner';
import {
  STALE_ANNOUNCEMENT_DEFAULTS,
  type AnnouncementBarConfig,
} from '@/components/store/layout/announcement-bar';

const ARABIC_CHAR_REGEX = /[\u0600-\u06FF]/;

const DEFAULT_ANNOUNCEMENT: AnnouncementBarConfig = {
  isVisible: true,
  mode: 'countdown',
  boldText: { ar: 'عروض جيفورا المميزة', en: 'Givora Special Offers' },
  subText: {
    ar: 'توصيل سريع وآمن لكل محافظات مصر وتغليف شيك يوصلك لحد باب البيت',
    en: 'Fast nationwide delivery across Egypt with stylish, protective packaging',
  },
  badge: { ar: 'عروض جيفورا', en: 'Givora Specials' },
  link: '/trending-gifts',
  countdownEndDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16),
  messages: [
    { ar: 'شحن سريع وآمن لكل محافظات ومراكز مصر لحد باب البيت', en: 'Fast, secure shipping across all Egyptian governorates' },
    { ar: 'تشكيلة واسعة ومتجددة من أجدد المنتجات التريندي وبوكسات الهدايا', en: 'Curated trendy products & gift boxes' },
    { ar: 'جودة مضمونة وتغليف شيك مع إمكانية الدفع عند الاستلام أو إنستاباي', en: 'Guaranteed quality, stylish packaging & flexible payment options' },
  ],
};

async function translateArToEn(text: string): Promise<string> {
  const clean = text.trim();
  if (!clean) return '';
  try {
    const res = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: clean, from: 'ar', to: 'en' }),
    });
    if (!res.ok) return clean;
    const data = await res.json();
    return typeof data?.translatedText === 'string' && data.translatedText.trim()
      ? data.translatedText.trim()
      : clean;
  } catch {
    return clean;
  }
}

function shouldAutoTranslateEn(
  ar: string | undefined,
  en: string | undefined,
  staleAr?: Set<string>,
  staleEn?: Set<string>
): boolean {
  const cleanAr = (ar || '').trim();
  const cleanEn = (en || '').trim();
  if (!cleanAr) return false;
  if (!cleanEn) return true;
  if (ARABIC_CHAR_REGEX.test(cleanEn)) return true;
  if (staleAr && staleEn && !staleAr.has(cleanAr) && staleEn.has(cleanEn)) return true;
  return false;
}

export default function AdminHomepageManagement() {
  const locale = (useLocale() === 'en' ? 'en' : 'ar') as Locale;
  const isAr = locale === 'ar';

  const [activeTab, setActiveTab] = useState<'hero' | 'announcement' | 'sections'>('hero');
  const [isSaving, setIsSaving] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  // 1. Hero Slides State
  const [slides, setSlides] = useState<HeroSlide[]>(DEFAULT_HERO_SLIDES);
  const [editingSlide, setEditingSlide] = useState<HeroSlide | null>(null);
  const [showSlideModal, setShowSlideModal] = useState(false);

  // 2. Announcement Bar State
  const [announcement, setAnnouncement] = useState<AnnouncementBarConfig>(DEFAULT_ANNOUNCEMENT);
  const [enTouched, setEnTouched] = useState<{ bold?: boolean; sub?: boolean; badge?: boolean }>({});

  // 3. Sections Ordering State
  const [sections, setSections] = useState([
    { id: 'announcement', name: { ar: 'شريط الإعلانات العلوي وعداد العروض', en: 'Top Announcement Bar & Offer Timer' }, isVisible: true, order: 1 },
    { id: 'hero', name: { ar: 'بنارات الصفحة الرئيسية بعرض الشاشة', en: 'Full-Width Hero Banners' }, isVisible: true, order: 2 },
    { id: 'categories', name: { ar: 'اختصارات الأقسام الرئيسية', en: 'Main Category Shortcuts' }, isVisible: true, order: 3 },
    { id: 'showcases', name: { ar: 'معارض المنتجات حسب الأقسام', en: 'Category Product Showcases' }, isVisible: true, order: 4 },
    { id: 'reviews', name: { ar: 'قسم آراء عملائنا (التقييمات المعتمدة)', en: 'Verified Customer Reviews' }, isVisible: true, order: 5 },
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
        const data = snap.data() as Partial<AnnouncementBarConfig>;
        setAnnouncement((prev) => ({
          ...prev,
          ...data,
          boldText: {
            ar: data.boldText?.ar ?? prev.boldText.ar,
            en: data.boldText?.en ?? prev.boldText.en,
          },
          subText: {
            ar: data.subText?.ar ?? prev.subText.ar,
            en: data.subText?.en ?? prev.subText.en,
          },
          badge: {
            ar: data.badge?.ar ?? prev.badge?.ar ?? '',
            en: data.badge?.en ?? prev.badge?.en ?? '',
          },
          messages: Array.isArray(data.messages) ? data.messages : prev.messages,
        }));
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
      alert(
        isAr
          ? 'حصل خطأ أثناء حفظ البانرات. تأكد من تسجيل الدخول كأدمن وجرب تاني.'
          : 'Failed to save hero banners. Please make sure you are signed in as admin and try again.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleAutoTranslateAnnouncement = async () => {
    setIsTranslating(true);
    try {
      const [boldEn, subEn, badgeEn, translatedMessages] = await Promise.all([
        translateArToEn(announcement.boldText.ar),
        translateArToEn(announcement.subText.ar),
        announcement.badge?.ar ? translateArToEn(announcement.badge.ar) : Promise.resolve(''),
        Promise.all(
          (announcement.messages || []).map(async (m) => ({
            ar: m.ar,
            en: m.ar.trim() ? await translateArToEn(m.ar) : '',
          }))
        ),
      ]);

      setAnnouncement((prev) => ({
        ...prev,
        boldText: { ...prev.boldText, en: boldEn },
        subText: { ...prev.subText, en: subEn },
        badge: { ar: prev.badge?.ar || '', en: badgeEn },
        messages: translatedMessages,
      }));
      setEnTouched({ bold: true, sub: true, badge: true });
    } finally {
      setIsTranslating(false);
    }
  };

  const handleSaveAnnouncement = async () => {
    setIsSaving(true);
    try {
      const next: AnnouncementBarConfig = {
        ...announcement,
        boldText: { ...announcement.boldText },
        subText: { ...announcement.subText },
        badge: { ar: announcement.badge?.ar || '', en: announcement.badge?.en || '' },
        messages: (announcement.messages || []).map((m) => ({ ...m })),
      };

      // Auto-sync English whenever Arabic was edited and English is empty, contains Arabic, or still holds a stale default
      const tasks: Promise<void>[] = [];

      if (
        !enTouched.bold &&
        shouldAutoTranslateEn(
          next.boldText.ar,
          next.boldText.en,
          STALE_ANNOUNCEMENT_DEFAULTS.boldAr,
          STALE_ANNOUNCEMENT_DEFAULTS.boldEn
        )
      ) {
        tasks.push(
          translateArToEn(next.boldText.ar).then((en) => {
            next.boldText.en = en;
          })
        );
      }

      if (
        !enTouched.sub &&
        shouldAutoTranslateEn(
          next.subText.ar,
          next.subText.en,
          STALE_ANNOUNCEMENT_DEFAULTS.subAr,
          STALE_ANNOUNCEMENT_DEFAULTS.subEn
        )
      ) {
        tasks.push(
          translateArToEn(next.subText.ar).then((en) => {
            next.subText.en = en;
          })
        );
      }

      if (
        next.badge &&
        !enTouched.badge &&
        shouldAutoTranslateEn(
          next.badge.ar,
          next.badge.en,
          STALE_ANNOUNCEMENT_DEFAULTS.badgeAr,
          STALE_ANNOUNCEMENT_DEFAULTS.badgeEn
        )
      ) {
        tasks.push(
          translateArToEn(next.badge.ar).then((en) => {
            if (next.badge) next.badge.en = en;
          })
        );
      }

      if (next.messages && next.messages.length > 0) {
        next.messages.forEach((m, idx) => {
          if (shouldAutoTranslateEn(m.ar, m.en)) {
            tasks.push(
              translateArToEn(m.ar).then((en) => {
                if (next.messages?.[idx]) next.messages[idx].en = en;
              })
            );
          }
        });
      }

      if (tasks.length > 0) {
        await Promise.all(tasks);
      }

      await setDoc(
        doc(getWriteDb(), 'website_settings', 'announcement_bar'),
        stripUndefinedDeep({
          ...next,
          updatedAt: new Date().toISOString(),
        }),
        { merge: true }
      );
      setAnnouncement(next);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 2500);
    } catch (err) {
      console.error('Failed to save announcement bar config:', err);
      alert(isAr ? 'حصل خطأ أثناء حفظ الشريط الإعلاني.' : 'Failed to save announcement bar settings.');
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
    if (!confirm(isAr ? 'هل أنت متأكد من حذف هذا البانر؟' : 'Are you sure you want to delete this banner?')) return;
    const filtered = slides.filter((s) => s.id !== id);
    handleSaveHeroSlides(filtered);
  };

  const handleOpenAddSlide = () => {
    setEditingSlide({
      id: `slide_${Date.now()}`,
      badge: { ar: 'تشكيلة جديدة', en: 'New Collection' },
      title: { ar: 'اكتب الجملة الرئيسية للبانر هنا', en: '' },
      subtitle: { ar: 'جملة تعريفية قصيرة وجذابة تظهر تحت العنوان فوق البانر.', en: '' },
      desktopImage: '',
      mobileImage: '',
      primaryCtaText: { ar: 'اطلب دلوقتي', en: 'Order Now' },
      primaryCtaLink: '#main-categories',
      secondaryCtaText: { ar: 'ابحث عن منتج', en: 'Search Product' },
      secondaryCtaLink: '/search',
    });
    setShowSlideModal(true);
  };

  const handleAutoTranslateSlide = async () => {
    if (!editingSlide) return;
    setIsTranslating(true);
    try {
      const [titleEn, subtitleEn, badgeEn, primaryEn, secondaryEn] = await Promise.all([
        translateArToEn(editingSlide.title.ar),
        editingSlide.subtitle?.ar ? translateArToEn(editingSlide.subtitle.ar) : Promise.resolve(''),
        editingSlide.badge?.ar ? translateArToEn(editingSlide.badge.ar) : Promise.resolve(''),
        editingSlide.primaryCtaText?.ar ? translateArToEn(editingSlide.primaryCtaText.ar) : Promise.resolve('Order Now'),
        editingSlide.secondaryCtaText?.ar ? translateArToEn(editingSlide.secondaryCtaText.ar) : Promise.resolve('Search Product'),
      ]);
      setEditingSlide((prev) =>
        prev
          ? {
              ...prev,
              title: { ...prev.title, en: titleEn },
              subtitle: { ar: prev.subtitle?.ar || '', en: subtitleEn },
              badge: { ar: prev.badge?.ar || '', en: badgeEn },
              primaryCtaText: { ar: prev.primaryCtaText?.ar || 'اطلب دلوقتي', en: primaryEn },
              secondaryCtaText: { ar: prev.secondaryCtaText?.ar || 'ابحث عن منتج', en: secondaryEn },
            }
          : prev
      );
    } finally {
      setIsTranslating(false);
    }
  };

  const handleSaveModalSlide = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSlide) return;
    if (!editingSlide.desktopImage?.trim()) {
      alert(isAr ? 'من فضلك ارفع صورة للبانر أو ضع رابط الصورة الأول' : 'Please upload a banner image or paste an image URL first.');
      return;
    }

    setIsSaving(true);
    try {
      const titleEn = shouldAutoTranslateEn(editingSlide.title.ar, editingSlide.title.en)
        ? await translateArToEn(editingSlide.title.ar)
        : editingSlide.title.en;

      const subtitleAr = editingSlide.subtitle?.ar || '';
      const subtitleEn = shouldAutoTranslateEn(subtitleAr, editingSlide.subtitle?.en)
        ? await translateArToEn(subtitleAr)
        : editingSlide.subtitle?.en || '';

      const badgeAr = editingSlide.badge?.ar || '';
      const badgeEn = shouldAutoTranslateEn(badgeAr, editingSlide.badge?.en)
        ? await translateArToEn(badgeAr)
        : editingSlide.badge?.en || '';

      const primaryAr = editingSlide.primaryCtaText?.ar || 'اطلب دلوقتي';
      const primaryEn = shouldAutoTranslateEn(primaryAr, editingSlide.primaryCtaText?.en)
        ? await translateArToEn(primaryAr)
        : editingSlide.primaryCtaText?.en || 'Order Now';

      const secondaryAr = editingSlide.secondaryCtaText?.ar || 'ابحث عن منتج';
      const secondaryEn = shouldAutoTranslateEn(secondaryAr, editingSlide.secondaryCtaText?.en)
        ? await translateArToEn(secondaryAr)
        : editingSlide.secondaryCtaText?.en || 'Search Product';

      const normalized: HeroSlide = {
        ...editingSlide,
        title: { ar: editingSlide.title.ar, en: titleEn },
        badge: { ar: badgeAr, en: badgeEn },
        subtitle: { ar: subtitleAr, en: subtitleEn },
        primaryCtaText: { ar: primaryAr, en: primaryEn },
        primaryCtaLink: editingSlide.primaryCtaLink?.trim() || '#main-categories',
        secondaryCtaText: { ar: secondaryAr, en: secondaryEn },
        secondaryCtaLink: editingSlide.secondaryCtaLink?.trim() || '/search',
      };

      const exists = slides.some((s) => s.id === normalized.id);
      const updated = exists
        ? slides.map((s) => (s.id === normalized.id ? normalized : s))
        : [...slides, normalized];

      await handleSaveHeroSlides(updated);
      setShowSlideModal(false);
      setEditingSlide(null);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-4 border-b border-[var(--border-color)]">
        <div>
          <h1 className="text-xl sm:text-3xl font-bold text-[var(--text-main)]">
            {isAr ? 'إدارة الصفحة الرئيسية والبنارات' : 'Homepage & Banners Management'}
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
            {isAr
              ? 'تحكم في بنارات العرض الكامل المتحركة، الجمل اللي بتظهر فوق كل بانر، وشريط الإعلانات العلوي بالعربي والإنجليزي'
              : 'Manage full-width hero banners, overlay copy, and the top announcement bar in both Arabic and English'}
          </p>
        </div>

        {savedSuccess && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 text-xs font-bold animate-in fade-in">
            <Check className="h-4 w-4" />
            <span>{isAr ? 'تم الحفظ وتحديث المتجر بنجاح' : 'Saved & storefront updated'}</span>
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
          <span>{isAr ? 'بنارات الواجهة الرئيسية' : 'Hero Banners'}</span>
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
          <span>{isAr ? 'الشريط الإعلاني' : 'Announcement Bar'}</span>
          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
              announcement.isVisible ? 'bg-emerald-100 text-emerald-800' : 'bg-neutral-200 text-neutral-600'
            }`}
          >
            {announcement.isVisible ? (isAr ? 'مفعل' : 'Active') : (isAr ? 'معطل' : 'Hidden')}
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
          <span>{isAr ? 'ترتيب الأقسام' : 'Sections Order'}</span>
        </button>
      </div>

      {/* TAB 1: FULL-WIDTH HERO BANNERS MANAGEMENT */}
      {activeTab === 'hero' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border-color)]">
            <div>
              <h2 className="text-base font-bold text-[var(--text-main)]">
                {isAr ? 'بنارات الواجهة الرئيسية (عرض الشاشة الكامل)' : 'Full-Width Homepage Hero Banners'}
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {isAr
                  ? 'البانرات بتتقلب تلقائياً كل 5 ثواني وعليها الجمل والأزرار في المنتصف — ارفع صور بالعرض (أو صورة مخصصة للموبايل) واكتب الجمل بالعربي والإنجليزي.'
                  : 'Banners rotate automatically every 5 seconds with centered copy & CTAs — upload desktop/mobile images and configure Arabic & English copy.'}
              </p>
            </div>

            <Button
              size="sm"
              onClick={handleOpenAddSlide}
              leftIcon={<Plus className="h-4 w-4" />}
              className="font-bold text-xs shrink-0 self-start sm:self-auto"
            >
              {isAr ? 'إضافة بانر جديد' : 'Add New Banner'}
            </Button>
          </div>

          {/* Slides List */}
          <div className="space-y-4">
            {slides.map((slide, index) => (
              <div
                key={slide.id || index}
                className="p-4 sm:p-5 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4"
              >
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 min-w-0 flex-1">
                  <div className="w-full sm:w-44 h-28 sm:h-24 rounded-xs bg-neutral-900 border border-[var(--border-color)] overflow-hidden relative flex-shrink-0">
                    {slide.desktopImage ? (
                      <>
                        <Image src={slide.desktopImage} alt={slide.title[locale] || slide.title.ar} fill className="object-cover" />
                        <div className="absolute inset-0 bg-black/45 flex flex-col items-center justify-center p-2 text-center">
                          <span className="text-[10px] font-extrabold text-white line-clamp-2 leading-tight">
                            {slide.title[locale] || slide.title.ar}
                          </span>
                        </div>
                      </>
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-neutral-400 text-xs">
                        {isAr ? 'بدون صورة' : 'No image'}
                      </div>
                    )}
                    <span className="absolute top-1.5 start-1.5 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px] font-mono font-bold">
                      #{index + 1}
                    </span>
                  </div>

                  <div className="space-y-1 min-w-0 flex-1">
                    {(slide.badge?.[locale] || slide.badge?.ar) && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-secondary)] inline-block">
                        {slide.badge?.[locale] || slide.badge?.ar}
                      </span>
                    )}
                    <h3 className="text-sm font-bold text-[var(--text-main)] line-clamp-1">
                      {slide.title[locale] || slide.title.ar}
                    </h3>
                    {(slide.subtitle?.[locale] || slide.subtitle?.ar) && (
                      <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                        {slide.subtitle?.[locale] || slide.subtitle?.ar}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-[var(--text-secondary)]">
                      <span className="px-2 py-0.5 rounded bg-[var(--bg-secondary)] font-semibold">
                        {isAr ? 'الزر 1:' : 'CTA 1:'} {slide.primaryCtaText?.[locale] || slide.primaryCtaText?.ar || (isAr ? 'اطلب دلوقتي' : 'Order Now')} ({slide.primaryCtaLink || '#main-categories'})
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[var(--bg-secondary)] font-semibold">
                        {isAr ? 'الزر 2:' : 'CTA 2:'} {slide.secondaryCtaText?.[locale] || slide.secondaryCtaText?.ar || (isAr ? 'ابحث عن منتج' : 'Search Product')}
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
                    title={isAr ? 'تحريك لأعلى' : 'Move Up'}
                  >
                    <MoveUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={index === slides.length - 1}
                    onClick={() => moveSlide(index, 'down')}
                    className="p-2 rounded border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] disabled:opacity-30 cursor-pointer"
                    title={isAr ? 'تحريك لأسفل' : 'Move Down'}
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
                    {isAr ? 'تعديل' : 'Edit'}
                  </Button>

                  <button
                    type="button"
                    onClick={() => deleteSlide(slide.id)}
                    className="p-2 text-[var(--text-secondary)] hover:text-red-500 rounded cursor-pointer"
                    title={isAr ? 'حذف البانر' : 'Delete Banner'}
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
                    {isAr ? 'تخصيص البانر والنصوص (عربي وإنجليزي)' : 'Customize Banner & Copy (AR & EN)'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowSlideModal(false)}
                    className="p-1 text-[var(--text-secondary)] hover:text-[var(--text-main)] cursor-pointer"
                    aria-label={isAr ? 'إغلاق' : 'Close'}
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
                      {isAr ? 'ارفع صورة البانر لمعاينة الشكل الحقيقي' : 'Upload a banner image to preview'}
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/45 to-black/75 flex flex-col items-center justify-center text-center p-4 space-y-2">
                    {(editingSlide.badge?.[locale] || editingSlide.badge?.ar) && (
                      <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/25 text-[10px] font-bold text-white">
                        {editingSlide.badge?.[locale] || editingSlide.badge?.ar}
                      </span>
                    )}
                    <h4 className="text-base sm:text-xl font-extrabold text-white leading-snug max-w-md line-clamp-2">
                      {editingSlide.title[locale] || editingSlide.title.ar || (isAr ? 'عنوان البانر الرئيسي' : 'Banner Headline')}
                    </h4>
                    {(editingSlide.subtitle?.[locale] || editingSlide.subtitle?.ar) && (
                      <p className="text-[11px] text-white/85 max-w-sm line-clamp-2">
                        {editingSlide.subtitle?.[locale] || editingSlide.subtitle?.ar}
                      </p>
                    )}
                    <div className="flex items-center gap-2 pt-1">
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-xs bg-white text-black text-[11px] font-extrabold">
                        <ShoppingBag className="h-3 w-3" />
                        {editingSlide.primaryCtaText?.[locale] || editingSlide.primaryCtaText?.ar || (isAr ? 'اطلب دلوقتي' : 'Order Now')}
                      </span>
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-xs bg-white/15 border border-white/40 text-white text-[11px] font-bold">
                        <Search className="h-3 w-3" />
                        {editingSlide.secondaryCtaText?.[locale] || editingSlide.secondaryCtaText?.ar || (isAr ? 'ابحث عن منتج' : 'Search Product')}
                      </span>
                    </div>
                  </div>
                </div>

                <form onSubmit={handleSaveModalSlide} className="space-y-4">
                  <div className="space-y-2">
                    <ImageKitUploader
                      label={isAr ? 'صورة البانر الرئيسية (ارفع صورة بعرض الشاشة — ضغط ورفع فوري) *' : 'Desktop Banner Image (Full-width upload) *'}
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
                      label={isAr ? 'أو الصق رابط الصورة مباشرة' : 'Or paste image URL directly'}
                      value={editingSlide.desktopImage || ''}
                      onChange={(e) =>
                        setEditingSlide({ ...editingSlide, desktopImage: e.target.value })
                      }
                      placeholder="https://ik.imagekit.io/..."
                      dir="ltr"
                      required
                    />
                  </div>

                  <div className="space-y-2 p-3 rounded-sm bg-[var(--bg-secondary)]/50 border border-[var(--border-color)]">
                    <ImageKitUploader
                      label={isAr ? 'صورة مخصصة للموبايل (اختياري — لو سبتها فاضية هتظهر نفس الصورة الأساسية)' : 'Optional Mobile Banner Image (falls back to desktop image if empty)'}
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
                          {isAr ? 'تم إضافة صورة مخصصة للموبايل' : 'Custom mobile image attached'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditingSlide({ ...editingSlide, mobileImage: '' })}
                          className="text-red-500 hover:underline font-bold cursor-pointer"
                        >
                          {isAr ? 'إزالة' : 'Remove'}
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs font-bold text-[var(--text-main)]">
                      {isAr ? 'نصوص البانر (عربي وإنجليزي)' : 'Banner Copy (Arabic & English)'}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      isLoading={isTranslating}
                      onClick={handleAutoTranslateSlide}
                      leftIcon={<Languages className="h-3.5 w-3.5" />}
                      className="text-xs"
                    >
                      {isAr ? 'ترجمة تلقائية للإنجليزية' : 'Auto-Translate to English'}
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label={isAr ? 'الجملة الرئيسية (عربي) *' : 'Headline (Arabic) *'}
                      value={editingSlide.title.ar}
                      onChange={(e) =>
                        setEditingSlide({
                          ...editingSlide,
                          title: { ...editingSlide.title, ar: e.target.value },
                        })
                      }
                      placeholder="مثال: كل اللي يعجبك ويكمّل ذوقك.. في مكان واحد"
                      dir="rtl"
                      required
                    />
                    <Input
                      label={isAr ? 'الجملة الرئيسية (إنجليزي)' : 'Headline (English)'}
                      value={editingSlide.title.en}
                      onChange={(e) =>
                        setEditingSlide({
                          ...editingSlide,
                          title: { ...editingSlide.title, en: e.target.value },
                        })
                      }
                      placeholder="Auto-translated on save if left blank"
                      dir="ltr"
                    />

                    <Textarea
                      label={isAr ? 'الجملة الفرعية (عربي - اختياري)' : 'Subtitle (Arabic - Optional)'}
                      value={editingSlide.subtitle?.ar || ''}
                      onChange={(e) =>
                        setEditingSlide({
                          ...editingSlide,
                          subtitle: { ar: e.target.value, en: editingSlide.subtitle?.en || '' },
                        })
                      }
                      dir="rtl"
                      rows={2}
                    />
                    <Textarea
                      label={isAr ? 'الجملة الفرعية (إنجليزي - اختياري)' : 'Subtitle (English - Optional)'}
                      value={editingSlide.subtitle?.en || ''}
                      onChange={(e) =>
                        setEditingSlide({
                          ...editingSlide,
                          subtitle: { ar: editingSlide.subtitle?.ar || '', en: e.target.value },
                        })
                      }
                      dir="ltr"
                      rows={2}
                    />

                    <Input
                      label={isAr ? 'الشارة الصغيرة (عربي - اختياري)' : 'Badge (Arabic - Optional)'}
                      value={editingSlide.badge?.ar || ''}
                      onChange={(e) =>
                        setEditingSlide({
                          ...editingSlide,
                          badge: { ar: e.target.value, en: editingSlide.badge?.en || '' },
                        })
                      }
                      placeholder="مثال: تشكيلة 2026 الجديدة"
                      dir="rtl"
                    />
                    <Input
                      label={isAr ? 'الشارة الصغيرة (إنجليزي - اختياري)' : 'Badge (English - Optional)'}
                      value={editingSlide.badge?.en || ''}
                      onChange={(e) =>
                        setEditingSlide({
                          ...editingSlide,
                          badge: { ar: editingSlide.badge?.ar || '', en: e.target.value },
                        })
                      }
                      placeholder="e.g. New 2026 Collection"
                      dir="ltr"
                    />

                    <Input
                      label={isAr ? 'نص الزر الأساسي (عربي)' : 'Primary CTA (Arabic)'}
                      value={editingSlide.primaryCtaText?.ar || 'اطلب دلوقتي'}
                      onChange={(e) =>
                        setEditingSlide({
                          ...editingSlide,
                          primaryCtaText: { ar: e.target.value, en: editingSlide.primaryCtaText?.en || '' },
                        })
                      }
                      dir="rtl"
                    />
                    <Input
                      label={isAr ? 'نص الزر الأساسي (إنجليزي)' : 'Primary CTA (English)'}
                      value={editingSlide.primaryCtaText?.en || ''}
                      onChange={(e) =>
                        setEditingSlide({
                          ...editingSlide,
                          primaryCtaText: { ar: editingSlide.primaryCtaText?.ar || 'اطلب دلوقتي', en: e.target.value },
                        })
                      }
                      placeholder="Order Now"
                      dir="ltr"
                    />

                    <Input
                      label={isAr ? 'وجهة الزر الأساسي' : 'Primary CTA Link'}
                      value={editingSlide.primaryCtaLink || '#main-categories'}
                      onChange={(e) =>
                        setEditingSlide({ ...editingSlide, primaryCtaLink: e.target.value })
                      }
                      dir="ltr"
                    />
                    <Input
                      label={isAr ? 'وجهة الزر الثانوي' : 'Secondary CTA Link'}
                      value={editingSlide.secondaryCtaLink || '/search'}
                      onChange={(e) =>
                        setEditingSlide({ ...editingSlide, secondaryCtaLink: e.target.value })
                      }
                      dir="ltr"
                    />

                    <Input
                      label={isAr ? 'نص الزر الثانوي (عربي)' : 'Secondary CTA (Arabic)'}
                      value={editingSlide.secondaryCtaText?.ar || 'ابحث عن منتج'}
                      onChange={(e) =>
                        setEditingSlide({
                          ...editingSlide,
                          secondaryCtaText: { ar: e.target.value, en: editingSlide.secondaryCtaText?.en || '' },
                        })
                      }
                      dir="rtl"
                    />
                    <Input
                      label={isAr ? 'نص الزر الثانوي (إنجليزي)' : 'Secondary CTA (English)'}
                      value={editingSlide.secondaryCtaText?.en || ''}
                      onChange={(e) =>
                        setEditingSlide({
                          ...editingSlide,
                          secondaryCtaText: { ar: editingSlide.secondaryCtaText?.ar || 'ابحث عن منتج', en: e.target.value },
                        })
                      }
                      placeholder="Search Product"
                      dir="ltr"
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-4 border-t border-[var(--border-color)]">
                    <Button type="button" variant="outline" onClick={() => setShowSlideModal(false)}>
                      {isAr ? 'إلغاء' : 'Cancel'}
                    </Button>
                    <Button type="submit" isLoading={isSaving} className="font-bold">
                      {isAr ? 'حفظ البانر وتحديث الموقع' : 'Save Banner & Update Store'}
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
                {isAr ? 'إعدادات الشريط الإعلاني العلوي وعداد العروض' : 'Top Announcement Bar & Offer Timer'}
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {isAr
                  ? 'اكتب النص العربي والإنجليزي بنفسك أو اضغط ترجمة تلقائية — ولن تتغير أي أرقام أو تفاصيل عند التحويل للإنجليزية.'
                  : 'Edit Arabic & English copy directly or click Auto-Translate — numbers and offer details stay 100% accurate across languages.'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[var(--text-main)]">
                {announcement.isVisible
                  ? (isAr ? 'الشريط ظاهر بالموقع' : 'Bar Visible')
                  : (isAr ? 'الشريط مخفي' : 'Bar Hidden')}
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
              {isAr ? 'نمط الشريط الإعلاني' : 'Announcement Bar Mode'}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                {
                  id: 'countdown',
                  label: isAr ? 'عداد عروض تنازلي' : 'Countdown Timer',
                  desc: isAr ? 'ساعات : دقائق : ثواني' : 'Hours : Minutes : Seconds',
                },
                {
                  id: 'fixed',
                  label: isAr ? 'شريط ثابت بولد' : 'Static Bold Bar',
                  desc: isAr ? 'جملة إعلانية بارزة' : 'Single highlighted promo line',
                },
                {
                  id: 'ticker',
                  label: isAr ? 'شريط متحرك (ماركي)' : 'Scrolling Ticker',
                  desc: isAr ? 'نصوص تتحرك بنعومة' : 'Smooth scrolling marquee',
                },
                {
                  id: 'slider',
                  label: isAr ? 'سلايدر متقلب' : 'Rotating Slider',
                  desc: isAr ? 'تبديل كل 4 ثواني' : 'Cycles every 4.5 seconds',
                },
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

          {/* Bilingual Copy Controls + Auto Translate Button */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-color)]">
            <span className="text-xs font-bold text-[var(--text-main)]">
              {isAr ? 'نصوص الشريط الإعلاني (عربي + إنجليزي)' : 'Announcement Copy (Arabic & English)'}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              isLoading={isTranslating}
              onClick={handleAutoTranslateAnnouncement}
              leftIcon={<Languages className="h-3.5 w-3.5" />}
              className="text-xs font-bold"
            >
              {isAr ? 'ترجمة العربي للإنجليزية تلقائياً' : 'Auto-Translate Arabic to English'}
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label={isAr ? 'النص العريض البولد (عربي) *' : 'Bold Headline (Arabic) *'}
              value={announcement.boldText.ar}
              onChange={(e) => {
                setEnTouched((prev) => ({ ...prev, bold: false }));
                setAnnouncement({
                  ...announcement,
                  boldText: { ar: e.target.value, en: '' },
                });
              }}
              dir="rtl"
              required
            />

            <Input
              label={isAr ? 'النص العريض البولد (إنجليزي)' : 'Bold Headline (English)'}
              value={announcement.boldText.en}
              onChange={(e) => {
                setEnTouched((prev) => ({ ...prev, bold: true }));
                setAnnouncement({
                  ...announcement,
                  boldText: { ...announcement.boldText, en: e.target.value },
                });
              }}
              placeholder={isAr ? 'يُترجم تلقائياً عند الحفظ لو تُرك فارغاً' : 'Auto-translated on save if left blank'}
              dir="ltr"
            />

            <Input
              label={isAr ? 'شارة العرض (عربي - اختياري)' : 'Offer Badge (Arabic - Optional)'}
              value={announcement.badge?.ar || ''}
              onChange={(e) => {
                setEnTouched((prev) => ({ ...prev, badge: false }));
                setAnnouncement({
                  ...announcement,
                  badge: { ar: e.target.value, en: '' },
                });
              }}
              dir="rtl"
            />

            <Input
              label={isAr ? 'شارة العرض (إنجليزي - اختياري)' : 'Offer Badge (English - Optional)'}
              value={announcement.badge?.en || ''}
              onChange={(e) => {
                setEnTouched((prev) => ({ ...prev, badge: true }));
                setAnnouncement({
                  ...announcement,
                  badge: { ar: announcement.badge?.ar || '', en: e.target.value },
                });
              }}
              placeholder={isAr ? 'يُترجم تلقائياً عند الحفظ' : 'Auto-translated on save'}
              dir="ltr"
            />

            <Input
              label={isAr ? 'النص التفصيلي المصاحب (عربي) *' : 'Supporting Text (Arabic) *'}
              value={announcement.subText.ar}
              onChange={(e) => {
                setEnTouched((prev) => ({ ...prev, sub: false }));
                setAnnouncement({
                  ...announcement,
                  subText: { ar: e.target.value, en: '' },
                });
              }}
              dir="rtl"
              required
            />

            <Input
              label={isAr ? 'النص التفصيلي المصاحب (إنجليزي)' : 'Supporting Text (English)'}
              value={announcement.subText.en}
              onChange={(e) => {
                setEnTouched((prev) => ({ ...prev, sub: true }));
                setAnnouncement({
                  ...announcement,
                  subText: { ...announcement.subText, en: e.target.value },
                });
              }}
              placeholder={isAr ? 'يُترجم تلقائياً عند الحفظ لو تُرك فارغاً' : 'Auto-translated on save if left blank'}
              dir="ltr"
            />

            <Input
              label={isAr ? 'رابط الزر / التوجيه' : 'Target Link / URL'}
              value={announcement.link || ''}
              onChange={(e) => setAnnouncement({ ...announcement, link: e.target.value })}
              placeholder="/trending-gifts"
              dir="ltr"
            />

            {announcement.mode === 'countdown' && (
              <Input
                label={isAr ? 'تاريخ ووقت انتهاء العرض' : 'Countdown End Date & Time'}
                type="datetime-local"
                value={announcement.countdownEndDate || ''}
                onChange={(e) =>
                  setAnnouncement({ ...announcement, countdownEndDate: e.target.value })
                }
                dir="ltr"
                required
              />
            )}
          </div>

          {/* Slider / Ticker Additional Messages Editor */}
          {(announcement.mode === 'slider' || announcement.mode === 'ticker') && (
            <div className="space-y-3 pt-4 border-t border-[var(--border-color)]">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-bold text-[var(--text-main)]">
                    {isAr ? 'رسائل الشريط المتحرك / السلايدر' : 'Slider / Ticker Messages'}
                  </h3>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {isAr
                      ? 'أضف أو عدّل الجمل التي تدور داخل الشريط بالعربي والإنجليزي.'
                      : 'Add or edit the rotating sentences shown in slider or ticker mode.'}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  leftIcon={<Plus className="h-3.5 w-3.5" />}
                  onClick={() =>
                    setAnnouncement((prev) => ({
                      ...prev,
                      messages: [...(prev.messages || []), { ar: '', en: '' }],
                    }))
                  }
                >
                  {isAr ? 'إضافة رسالة' : 'Add Message'}
                </Button>
              </div>

              <div className="space-y-2.5">
                {(announcement.messages || []).map((msg, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2.5 items-end p-3 rounded-xs border border-[var(--border-color)] bg-[var(--bg-secondary)]/50"
                  >
                    <Input
                      label={`${isAr ? 'الرسالة' : 'Message'} #${idx + 1} (${isAr ? 'عربي' : 'AR'})`}
                      value={msg.ar}
                      onChange={(e) => {
                        const updated = [...(announcement.messages || [])];
                        updated[idx] = { ar: e.target.value, en: '' };
                        setAnnouncement({ ...announcement, messages: updated });
                      }}
                      dir="rtl"
                    />
                    <Input
                      label={`${isAr ? 'الرسالة' : 'Message'} #${idx + 1} (${isAr ? 'إنجليزي' : 'EN'})`}
                      value={msg.en}
                      onChange={(e) => {
                        const updated = [...(announcement.messages || [])];
                        updated[idx] = { ...updated[idx], en: e.target.value };
                        setAnnouncement({ ...announcement, messages: updated });
                      }}
                      placeholder={isAr ? 'يُترجم تلقائياً عند الحفظ' : 'Auto-translated on save'}
                      dir="ltr"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const updated = (announcement.messages || []).filter((_, i) => i !== idx);
                        setAnnouncement({ ...announcement, messages: updated });
                      }}
                      className="p-2.5 text-neutral-400 hover:text-red-500 rounded cursor-pointer"
                      title={isAr ? 'حذف الرسالة' : 'Delete message'}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Dual Live Preview (AR + EN) */}
          <div className="p-4 rounded-xs border border-[var(--border-color)] bg-[var(--bg-secondary)] space-y-3">
            <span className="text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider block">
              {isAr ? 'معاينة حية للغتين كما ستظهر للزوار:' : 'Live Bilingual Preview (Arabic & English):'}
            </span>

            <div dir="rtl" className="bg-neutral-950 text-white p-2.5 rounded-xs text-xs font-bold flex flex-wrap items-center justify-center gap-2 text-center">
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-white/15 text-neutral-300 font-mono">AR</span>
              {announcement.badge?.ar && (
                <span className="bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded-full text-[10px]">
                  {announcement.badge.ar}
                </span>
              )}
              <span className="font-extrabold">{announcement.boldText.ar}:</span>
              <span className="text-neutral-300 font-normal">{announcement.subText.ar}</span>
              {announcement.mode === 'countdown' && (
                <span className="bg-neutral-900 border border-neutral-800 px-2 py-0.5 text-amber-300 rounded font-mono" dir="ltr">
                  23:59:59
                </span>
              )}
            </div>

            <div dir="ltr" className="bg-neutral-950 text-white p-2.5 rounded-xs text-xs font-bold flex flex-wrap items-center justify-center gap-2 text-center">
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-white/15 text-neutral-300 font-mono">EN</span>
              {(announcement.badge?.en || announcement.badge?.ar) && (
                <span className="bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded-full text-[10px]">
                  {announcement.badge?.en || `(${isAr ? 'سيُترجم تلقائياً' : 'auto-translated on save'})`}
                </span>
              )}
              <span className="font-extrabold">
                {announcement.boldText.en || `(${isAr ? 'سيُترجم تلقائياً عند الحفظ' : 'auto-translated on save'})`}:
              </span>
              <span className="text-neutral-300 font-normal">
                {announcement.subText.en || ''}
              </span>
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
              {isAr ? 'حفظ إعدادات الشريط الإعلاني' : 'Save Announcement Bar Settings'}
            </Button>
          </div>
        </div>
      )}

      {/* TAB 3: SECTIONS ORDER & VISIBILITY */}
      {activeTab === 'sections' && (
        <div className="bg-[var(--card-bg)] p-4 sm:p-6 rounded-sm border border-[var(--border-color)] shadow-xs space-y-4">
          <div className="pb-3 border-b border-[var(--border-color)]">
            <h2 className="text-base font-bold text-[var(--text-main)]">
              {isAr ? 'ترتيب وتفعيل أقسام الصفحة الرئيسية' : 'Homepage Sections Order & Visibility'}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {isAr
                ? 'تحكم في إظهار أو إخفاء أي قسم أو إعادة ترتيب تسلسله بالصفحة الرئيسية'
                : 'Show, hide, or reorder homepage sections'}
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
                    {section.name[locale]}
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
                    {section.isVisible ? (isAr ? 'ظاهر' : 'Visible') : (isAr ? 'مخفي' : 'Hidden')}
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
