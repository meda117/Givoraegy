'use client';
import { useState, useEffect } from 'react';
import Image from 'next/image';
import {
  Eye,
  EyeOff,
  MoveUp,
  MoveDown,
  Edit,
  Save,
  Check,
  RefreshCw,
  Plus,
  Trash2,
  Sparkles,
  SlidersHorizontal,
  Flame,
  Clock,
  Layout,
  Sliders,
  Bell,
  ArrowRight,
  Upload,
} from 'lucide-react';
import { doc, getDoc, setDoc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import type { Locale } from '@/types';
import type { HeroSlide } from '@/components/store/home/hero-banner';
import type { AnnouncementBarConfig } from '@/components/store/layout/announcement-bar';

// Default initial slides if empty in Firestore
const DEFAULT_HERO_SLIDES: HeroSlide[] = [
  {
    id: 'slide-1',
    badge: { ar: 'تشكيلة 2026 الحصرية', en: 'Exclusive 2026 Collection' },
    title: { ar: 'مش مجرد هدية.. دي لحظة هتفضل فاكرها', en: 'More than a gift — a moment you will always remember' },
    subtitle: { ar: 'بوكسات هدايا متكاملة، مصممة بأعلى معايير الفخامة مع تغليف ملكي وكارت إهداء مخصص بكلماتك.', en: 'Signature luxury gift boxes crafted with high-end packaging and personalized message cards.' },
    desktopImage: 'https://images.unsplash.com/photo-1549465220-1a8b9238cd48?q=80&w=1200&auto=format&fit=crop',
    primaryCtaText: { ar: 'استكشف بوكسات الهدايا', en: 'Explore Gift Boxes' },
    primaryCtaLink: '/gift-boxes',
    secondaryCtaText: { ar: 'الهدايا الأكثر طلباً', en: 'Best Sellers' },
    secondaryCtaLink: '/trending-gifts',
    tagline: { ar: 'بوكس اللحظات الخاصة يبدأ من 650 ج.م', en: 'Signature Gift Box starting from 650 EGP' },
  },
  {
    id: 'slide-2',
    badge: { ar: 'تخصيص فوري بالاسم والصور', en: 'Custom Name & Laser Engraving' },
    title: { ar: 'كل قطعة لها قصة.. خصص هديتك باسم من تحب', en: 'Every piece has a story — customize with their name' },
    subtitle: { ar: 'حفر بالليزر وطباعة عالية الدقة على السلاسل، الميداليات، والهدايا المميزة بجودة تدوم للأبد.', en: 'Precision laser engraving and high-definition customization crafted to last forever.' },
    desktopImage: 'https://images.unsplash.com/photo-1513519245088-0e12902e5a38?q=80&w=1200&auto=format&fit=crop',
    primaryCtaText: { ar: 'صمم هديتك المخصصة', en: 'Design Personalized Gift' },
    primaryCtaLink: '/trending-gifts',
    secondaryCtaText: { ar: 'تسوق الآن', en: 'Shop Now' },
    secondaryCtaLink: '/gift-boxes',
    tagline: { ar: 'حفر ليزر وتغليف أنيق', en: 'Free Laser Engraving & Premium Packaging' },
  },
  {
    id: 'slide-3',
    badge: { ar: 'شحن سريع لكافة محافظات مصر', en: 'Fast Nationwide Delivery' },
    title: { ar: 'توصيل سريع وموثوق لباب البيت في جميع محافظات ومراكز مصر', en: 'Fast doorstep delivery across all Egyptian governorates' },
    subtitle: { ar: 'من القاهرة والإسكندرية وحتى البحيرة والدلتا والصعيد، هديتك بتوصل في موعدها بأمان ومعاينة عند الاستلام.', en: 'From Cairo & Alexandria to Beheira and Upper Egypt, delivered on time with inspection guaranteed.' },
    desktopImage: 'https://images.unsplash.com/photo-1512909006721-3d6018887383?q=80&w=1200&auto=format&fit=crop',
    primaryCtaText: { ar: 'اطلب هديتك الآن', en: 'Order Your Gift' },
    primaryCtaLink: '/gift-boxes',
    secondaryCtaText: { ar: 'عروض الموسم', en: 'Seasonal Offers' },
    secondaryCtaLink: '/trending-gifts',
    tagline: { ar: 'شحن مجاني للطلبات فوق 1000 ج.م', en: 'Free Shipping on orders over 1000 EGP' },
  },
];

const DEFAULT_ANNOUNCEMENT: AnnouncementBarConfig = {
  isVisible: true,
  allowDismiss: true,
  mode: 'countdown',
  boldText: { ar: 'عروض الموسم الحصرية', en: 'Season Special Offer' },
  subText: { ar: 'شحن مجاني لكافة محافظات مصر للطلبات فوق 1000 ج.م مع كارت إهداء مجاني', en: 'Free shipping across Egypt on orders over 1000 EGP + complimentary gift card' },
  badge: { ar: 'لفترة محدودة', en: 'Limited Time' },
  link: '/gift-boxes',
  countdownEndDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16),
  messages: [
    { ar: 'شحن مجاني وتوصيل سريع لكافة محافظات ومراكز مصر', en: 'Free shipping & fast delivery across all Egypt governorates' },
    { ar: 'مش مجرد هدية.. لحظة تذكارية تدوم بتغليف أنيق', en: 'More than a gift — an unforgettable memorable moment' },
    { ar: 'تخصيص فوري بالاسم وحفر ليزر عالي الدقة على هداياك', en: 'Instant personalization with precision laser engraving' },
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
    { id: 'hero', name: { ar: 'سلايدر الهيرو التفاعلي', en: 'Hero Carousel' }, isVisible: true, order: 2 },
    { id: 'categories', name: { ar: 'بطاقات الأقسام الرئيسية', en: 'Category Cards' }, isVisible: true, order: 3 },
    { id: 'boxes', name: { ar: 'قسم بوكسات الهدايا (عرض مخصص)', en: 'Signature Gift Boxes' }, isVisible: true, order: 4 },
    { id: 'personalized', name: { ar: 'قسم الهدايا المخصصة بالاسم والحفر', en: 'Personalized Gifts' }, isVisible: true, order: 5 },
    { id: 'trending', name: { ar: 'قسم الهدايا الأكثر طلباً وتريند', en: 'Trending Gifts Rail' }, isVisible: true, order: 6 },
    { id: 'reviews', name: { ar: 'قسم آراء عملائنا (التقييمات المعتمدة)', en: 'Customer Reviews' }, isVisible: true, order: 7 },
  ]);

  // Load settings on mount
  useEffect(() => {
    // Load Hero Slides
    getDoc(doc(db, 'website_settings', 'hero_carousel')).then((snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (Array.isArray(data.slides) && data.slides.length > 0) {
          setSlides(data.slides);
        }
      }
    });

    // Load Announcement Bar
    getDoc(doc(db, 'website_settings', 'announcement_bar')).then((snap) => {
      if (snap.exists()) {
        setAnnouncement((prev) => ({ ...prev, ...(snap.data() as any) }));
      }
    });
  }, []);

  // Save Hero Slides
  const handleSaveHeroSlides = async (slidesList: HeroSlide[]) => {
    setIsSaving(true);
    try {
      await setDoc(
        doc(db, 'website_settings', 'hero_carousel'),
        {
          slides: slidesList,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      setSlides(slidesList);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 2500);
    } catch (err) {
      console.error('Failed to save hero slides:', err);
    } finally {
      setIsSaving(false);
    }
  };

  // Save Announcement Bar
  const handleSaveAnnouncement = async () => {
    setIsSaving(true);
    try {
      await setDoc(
        doc(db, 'website_settings', 'announcement_bar'),
        {
          ...announcement,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 2500);
    } catch (err) {
      console.error('Failed to save announcement bar config:', err);
    } finally {
      setIsSaving(false);
    }
  };

  // Reorder Slide
  const moveSlide = (index: number, direction: 'up' | 'down') => {
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= slides.length) return;
    const copy = [...slides];
    const temp = copy[index];
    copy[index] = copy[target];
    copy[target] = temp;
    handleSaveHeroSlides(copy);
  };

  // Delete Slide
  const deleteSlide = (id: string) => {
    if (!confirm(isAr ? 'هل أنت متأكد من حذف هذه الشريحة؟' : 'Are you sure you want to delete this slide?')) return;
    const filtered = slides.filter((s) => s.id !== id);
    handleSaveHeroSlides(filtered);
  };

  // Open modal to add new slide
  const handleOpenAddSlide = () => {
    setEditingSlide({
      id: `slide_${Date.now()}`,
      badge: { ar: 'عرض جديد', en: 'New Offer' },
      title: { ar: 'عنوان البانر الرئيسي هنا', en: 'Hero Banner Title' },
      subtitle: { ar: 'وصف قصير وجذاب يعبر عن فخامة الهدية وتفاصيلها الخاصة.', en: 'Short luxury description.' },
      desktopImage: 'https://images.unsplash.com/photo-1549465220-1a8b9238cd48?q=80&w=1200&auto=format&fit=crop',
      primaryCtaText: { ar: 'تسوق الآن', en: 'Shop Now' },
      primaryCtaLink: '/gift-boxes',
      secondaryCtaText: { ar: 'استكشف التشكيلة', en: 'Explore' },
      secondaryCtaLink: '/trending-gifts',
      tagline: { ar: 'هدايا استثنائية من جيفورا', en: 'Exceptional Gifts' },
    });
    setShowSlideModal(true);
  };

  // Save modal slide
  const handleSaveModalSlide = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSlide) return;

    const exists = slides.some((s) => s.id === editingSlide.id);
    const updated = exists
      ? slides.map((s) => (s.id === editingSlide.id ? editingSlide : s))
      : [...slides, editingSlide];

    handleSaveHeroSlides(updated);
    setShowSlideModal(false);
    setEditingSlide(null);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-[var(--border-color)]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text-main)]">
            {isAr ? 'إدارة الصفحة الرئيسية وبنارات الهيرو' : 'Homepage & Hero Management'}
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            {isAr
              ? 'التحكم في بنارات الهيرو المتحركة، إعدادات شريط الإعلانات وعداد العروض، وترتيب الأقسام'
              : 'Manage hero carousel slides, announcement bar with countdown timer, and section order'}
          </p>
        </div>

        {savedSuccess && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 text-xs font-bold animate-in fade-in">
            <Check className="h-4 w-4" />
            <span>{isAr ? 'تم الحفظ في فايربيز بنجاح!' : 'Saved successfully!'}</span>
          </span>
        )}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-[var(--border-color)]">
        <button
          type="button"
          onClick={() => setActiveTab('hero')}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'hero'
              ? 'border-black text-black dark:border-white dark:text-white'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-main)]'
          }`}
        >
          <Sparkles className="h-4 w-4" />
          <span>{isAr ? 'بنارات الهيرو المتحركة (Carousel)' : 'Hero Slides'}</span>
          <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--bg-secondary)] font-mono">
            {slides.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('announcement')}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'announcement'
              ? 'border-black text-black dark:border-white dark:text-white'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-main)]'
          }`}
        >
          <Bell className="h-4 w-4" />
          <span>{isAr ? 'الشريط الإعلاني وعداد العروض' : 'Announcement Bar'}</span>
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${announcement.isVisible ? 'bg-emerald-100 text-emerald-800' : 'bg-neutral-200 text-neutral-600'}`}>
            {announcement.isVisible ? (isAr ? 'مفعل' : 'On') : (isAr ? 'معطل' : 'Off')}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('sections')}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'sections'
              ? 'border-black text-black dark:border-white dark:text-white'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-main)]'
          }`}
        >
          <Layout className="h-4 w-4" />
          <span>{isAr ? 'ترتيب وتفعيل الأقسام' : 'Sections Layout'}</span>
        </button>
      </div>

      {/* TAB 1: HERO CAROUSEL MANAGEMENT */}
      {activeTab === 'hero' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
            <div>
              <h2 className="text-base font-bold text-[var(--text-main)]">
                {isAr ? 'شرائح وبنارات الهيرو المعروضة بالموقع' : 'Hero Carousel Slides'}
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {isAr
                  ? 'تتقلب الشرائح تلقائياً في الصفحة الرئيسية مع إمكانية التقديم والتأخير والتحكم الكامل في الصور والنصوص'
                  : 'Slides auto-rotate on the homepage with full control over images, links, and titles.'}
              </p>
            </div>

            <Button
              size="sm"
              onClick={handleOpenAddSlide}
              leftIcon={<Plus className="h-4 w-4" />}
              className="font-bold text-xs"
            >
              {isAr ? 'إضافة شريحة هيرو جديدة' : 'Add New Slide'}
            </Button>
          </div>

          {/* Slides List */}
          <div className="space-y-4">
            {slides.map((slide, index) => (
              <div
                key={slide.id || index}
                className="p-5 rounded-sm border border-[var(--border-color)] bg-[var(--card-bg)] shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4"
              >
                {/* Thumbnail Preview */}
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-24 h-16 rounded-xs bg-[var(--bg-secondary)] border border-[var(--border-color)] overflow-hidden relative flex-shrink-0">
                    {slide.desktopImage ? (
                      <Image src={slide.desktopImage} alt={slide.title.ar} fill className="object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-neutral-400 text-xs">No image</div>
                    )}
                  </div>

                  <div className="space-y-1 min-w-0">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-secondary)] inline-block">
                      {slide.badge.ar}
                    </span>
                    <h3 className="text-sm font-bold text-[var(--text-main)] truncate max-w-md">
                      {slide.title.ar}
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)] truncate max-w-md">
                      {slide.subtitle.ar}
                    </p>
                    <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                      <span>الزر: <strong>{slide.primaryCtaText.ar}</strong> ({slide.primaryCtaLink})</span>
                    </div>
                  </div>
                </div>

                {/* Actions & Ordering */}
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => moveSlide(index, 'up')}
                    className="p-1.5 rounded border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] disabled:opacity-30"
                    title="تحريك لأعلى"
                  >
                    <MoveUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={index === slides.length - 1}
                    onClick={() => moveSlide(index, 'down')}
                    className="p-1.5 rounded border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] disabled:opacity-30"
                    title="تحريك لأسفل"
                  >
                    <MoveDown className="h-4 w-4" />
                  </button>

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditingSlide(slide);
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
                    className="p-1.5 text-[var(--text-secondary)] hover:text-red-500 rounded"
                    title="حذف الشريحة"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Modal for Add / Edit Slide */}
          {showSlideModal && editingSlide && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in">
              <div className="bg-[var(--card-bg)] w-full max-w-2xl rounded-sm border border-[var(--border-color)] p-6 shadow-2xl max-h-[90vh] overflow-y-auto space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
                  <h3 className="text-base font-bold text-[var(--text-main)]">
                    {isAr ? 'تعديل شريحة الهيرو' : 'Edit Hero Slide'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowSlideModal(false)}
                    className="text-[var(--text-secondary)] hover:text-[var(--text-main)] text-sm font-bold"
                  >
                    ✕
                  </button>
                </div>

                <form onSubmit={handleSaveModalSlide} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label={isAr ? 'العنوان البارز الصغير (Badge)' : 'Badge / Eyebrow'}
                      value={editingSlide.badge.ar}
                      onChange={(e) => setEditingSlide({ ...editingSlide, badge: { ...editingSlide.badge, ar: e.target.value } })}
                      required
                    />
                    <Input
                      label={isAr ? 'الجملة الإضافية (Tagline أسفل الصورة)' : 'Tagline'}
                      value={editingSlide.tagline?.ar || ''}
                      onChange={(e) => setEditingSlide({ ...editingSlide, tagline: { ar: e.target.value, en: e.target.value } })}
                    />

                    <div className="sm:col-span-2">
                      <Input
                        label={isAr ? 'عنوان البانر الرئيسي (Headline)' : 'Main Title'}
                        value={editingSlide.title.ar}
                        onChange={(e) => setEditingSlide({ ...editingSlide, title: { ...editingSlide.title, ar: e.target.value } })}
                        required
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <Textarea
                        label={isAr ? 'الوصف الترحيبي (Subtitle)' : 'Subtitle'}
                        value={editingSlide.subtitle.ar}
                        onChange={(e) => setEditingSlide({ ...editingSlide, subtitle: { ...editingSlide.subtitle, ar: e.target.value } })}
                        rows={2}
                        required
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <Input
                        label={isAr ? 'رابط صورة البانر (Desktop Image URL)' : 'Desktop Image URL'}
                        value={editingSlide.desktopImage || ''}
                        onChange={(e) => setEditingSlide({ ...editingSlide, desktopImage: e.target.value })}
                        placeholder="https://..."
                        required
                      />
                    </div>

                    <Input
                      label={isAr ? 'نص الزر الأساسي' : 'Primary Button Text'}
                      value={editingSlide.primaryCtaText.ar}
                      onChange={(e) => setEditingSlide({ ...editingSlide, primaryCtaText: { ...editingSlide.primaryCtaText, ar: e.target.value } })}
                      required
                    />
                    <Input
                      label={isAr ? 'رابط الزر الأساسي' : 'Primary Button Link'}
                      value={editingSlide.primaryCtaLink}
                      onChange={(e) => setEditingSlide({ ...editingSlide, primaryCtaLink: e.target.value })}
                      required
                    />

                    <Input
                      label={isAr ? 'نص الزر الثانوي (اختياري)' : 'Secondary Button Text'}
                      value={editingSlide.secondaryCtaText?.ar || ''}
                      onChange={(e) => setEditingSlide({ ...editingSlide, secondaryCtaText: { ar: e.target.value, en: e.target.value } })}
                    />
                    <Input
                      label={isAr ? 'رابط الزر الثانوي' : 'Secondary Button Link'}
                      value={editingSlide.secondaryCtaLink || ''}
                      onChange={(e) => setEditingSlide({ ...editingSlide, secondaryCtaLink: e.target.value })}
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-4 border-t border-[var(--border-color)]">
                    <Button type="button" variant="outline" onClick={() => setShowSlideModal(false)}>
                      {isAr ? 'إلغاء' : 'Cancel'}
                    </Button>
                    <Button type="submit" isLoading={isSaving} className="font-bold">
                      {isAr ? 'حفظ الشريحة وتحديث الموقع' : 'Save & Update'}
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
        <div className="bg-[var(--card-bg)] p-6 rounded-sm border border-[var(--border-color)] shadow-xs space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-[var(--border-color)]">
            <div>
              <h2 className="text-base font-bold text-[var(--text-main)]">
                {isAr ? 'إعدادات الشريط الإعلاني العلوي وعداد العروض' : 'Announcement Bar & Countdown'}
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {isAr
                  ? 'تحكم في ظهور الشريط، نمط العرض (ثابت، شريط متحرك، متقلب سلايدر، أو عداد عروض تنازلي)'
                  : 'Control visibility, animation modes (fixed, marquee, slider, or countdown timer).'}
              </p>
            </div>

            {/* Toggles: Visibility & Close Button */}
            <div className="flex flex-wrap items-center gap-6">
              {/* Allow Dismiss Toggle Switch */}
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[var(--text-main)]">
                  {announcement.allowDismiss !== false ? (isAr ? 'زر الإغلاق مفعل' : 'Dismiss Enabled') : (isAr ? 'زر الإغلاق معطل' : 'Dismiss Disabled')}
                </span>
                <button
                  type="button"
                  onClick={() => setAnnouncement({ ...announcement, allowDismiss: announcement.allowDismiss === false ? true : false })}
                  className={`w-12 h-6 rounded-full transition-colors relative cursor-pointer ${announcement.allowDismiss !== false ? 'bg-black dark:bg-white' : 'bg-neutral-300 dark:bg-neutral-700'}`}
                  title={isAr ? 'السماح للزوار بإغلاق الشريط الإعلاني' : 'Allow visitors to dismiss announcement bar'}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-white dark:bg-black transition-transform absolute top-1 ${announcement.allowDismiss !== false ? 'start-7' : 'start-1'}`}
                  />
                </button>
              </div>

              {/* Visibility Toggle Switch */}
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[var(--text-main)]">
                  {announcement.isVisible ? (isAr ? 'الشريط ظاهر بالموقع' : 'Visible') : (isAr ? 'الشريط مخفي' : 'Hidden')}
                </span>
                <button
                  type="button"
                  onClick={() => setAnnouncement({ ...announcement, isVisible: !announcement.isVisible })}
                  className={`w-12 h-6 rounded-full transition-colors relative cursor-pointer ${announcement.isVisible ? 'bg-black dark:bg-white' : 'bg-neutral-300 dark:bg-neutral-700'}`}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-white dark:bg-black transition-transform absolute top-1 ${announcement.isVisible ? 'start-7' : 'start-1'}`}
                  />
                </button>
              </div>
            </div>
          </div>

          {/* Mode Selector */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-[var(--text-main)] block">
              {isAr ? 'نمط الشريط الإعلاني' : 'Announcement Mode'}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { id: 'countdown', label: isAr ? 'عداد عروض تنازلي' : 'Countdown Timer', desc: isAr ? 'ساعات : دقائق : ثواني' : 'HH:MM:SS clock' },
                { id: 'fixed', label: isAr ? 'شريط ثابت بولد' : 'Fixed Bold Bar', desc: isAr ? 'جملة إعلانية بارزة' : 'Bold static headline' },
                { id: 'ticker', label: isAr ? 'شريط متحرك (ماركي)' : 'Marquee Ticker', desc: isAr ? 'نصوص تتحرك بنعومة' : 'Continuous scroll' },
                { id: 'slider', label: isAr ? 'سلايدر متقلب' : 'Auto Slider', desc: isAr ? 'تبديل كل 4 ثواني' : 'Auto-fade messages' },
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

          {/* Content Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <Input
              label={isAr ? 'النص العريض البولد (Bold Headline)' : 'Bold Text'}
              value={announcement.boldText.ar}
              onChange={(e) => setAnnouncement({ ...announcement, boldText: { ...announcement.boldText, ar: e.target.value } })}
              placeholder={isAr ? 'مثال: عروض الموسم الحصرية' : 'Bold text'}
              required
            />

            <Input
              label={isAr ? 'شارة العرض (Badge)' : 'Badge Text'}
              value={announcement.badge?.ar || ''}
              onChange={(e) => setAnnouncement({ ...announcement, badge: { ar: e.target.value, en: e.target.value } })}
              placeholder={isAr ? 'مثال: لفترة محدودة' : 'Badge'}
            />

            <div className="sm:col-span-2">
              <Input
                label={isAr ? 'النص التفصيلي المصاحب' : 'Subtext Description'}
                value={announcement.subText.ar}
                onChange={(e) => setAnnouncement({ ...announcement, subText: { ...announcement.subText, ar: e.target.value } })}
                placeholder={isAr ? 'مثال: شحن مجاني لكافة محافظات مصر للطلبات فوق 1000 ج.م' : 'Subtext'}
                required
              />
            </div>

            <Input
              label={isAr ? 'رابط الزر / التوجيه' : 'Destination Link'}
              value={announcement.link || ''}
              onChange={(e) => setAnnouncement({ ...announcement, link: e.target.value })}
              placeholder="/gift-boxes"
            />

            {/* Countdown Target Time Input (Only if countdown mode) */}
            {announcement.mode === 'countdown' && (
              <Input
                label={isAr ? 'تاريخ ووقت انتهاء العرض (للعداد التنازلي)' : 'Countdown End Date & Time'}
                type="datetime-local"
                value={announcement.countdownEndDate || ''}
                onChange={(e) => setAnnouncement({ ...announcement, countdownEndDate: e.target.value })}
                required
              />
            )}
          </div>

          {/* Live Preview Box */}
          <div className="p-4 rounded-xs border border-[var(--border-color)] bg-[var(--bg-secondary)] space-y-2">
            <span className="text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider block">
              {isAr ? 'معاينة حية كما ستظهر للزوار في قمة الموقع:' : 'Live Preview:'}
            </span>
            <div className="bg-neutral-950 text-white p-2.5 rounded-xs text-xs font-bold flex items-center justify-center gap-2">
              {announcement.badge?.ar && (
                <span className="bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded-full text-[10px]">
                  {announcement.badge.ar}
                </span>
              )}
              <span className="font-extrabold">{announcement.boldText.ar}:</span>
              <span className="text-neutral-300 font-normal">{announcement.subText.ar}</span>
              {announcement.mode === 'countdown' && (
                <span className="bg-neutral-900 border border-neutral-800 px-2 py-0.5 text-amber-300 rounded font-mono">
                  ⏱️ 23:59:59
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
              className="font-bold px-8"
              rightIcon={<Check className="h-4 w-4" />}
            >
              {isAr ? 'حفظ إعدادات الشريط الإعلاني' : 'Save Announcement Bar'}
            </Button>
          </div>
        </div>
      )}

      {/* TAB 3: SECTIONS ORDER & VISIBILITY */}
      {activeTab === 'sections' && (
        <div className="bg-[var(--card-bg)] p-6 rounded-sm border border-[var(--border-color)] shadow-xs space-y-4">
          <div className="pb-3 border-b border-[var(--border-color)]">
            <h2 className="text-base font-bold text-[var(--text-main)]">
              {isAr ? 'ترتيب وتفعيل أقسام الصفحة الرئيسية' : 'Sections Ordering & Visibility'}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {isAr
                ? 'تحكم في إظهار أو إخفاء أي قسم أو إعادة ترتيب تسلسله بالصفحة الرئيسية'
                : 'Control visibility and display order of homepage blocks.'}
            </p>
          </div>

          <div className="space-y-3">
            {sections.map((section, idx) => (
              <div
                key={section.id}
                className="p-3.5 rounded-sm border border-[var(--border-color)] bg-[var(--bg-secondary)] flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3">
                  <span className="w-6 h-6 rounded-full bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 flex items-center justify-center text-xs font-bold">
                    {idx + 1}
                  </span>
                  <span className="text-sm font-bold text-[var(--text-main)]">
                    {section.name.ar}
                  </span>
                </div>

                <div className="flex items-center gap-2">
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
                    className="p-1 rounded border border-[var(--border-color)] hover:bg-[var(--card-bg)] disabled:opacity-30"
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
                    className="p-1 rounded border border-[var(--border-color)] hover:bg-[var(--card-bg)] disabled:opacity-30"
                  >
                    <MoveDown className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const next = sections.map((s, i) => (i === idx ? { ...s, isVisible: !s.isVisible } : s));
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
