'use client';
import { useState, useEffect } from 'react';
import { FileText, Check, Sparkles } from 'lucide-react';
import { collection, doc, getDocs, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import type { Locale } from '@/types';

interface PageEntry {
  slug: string;
  nameAr: string;
  nameEn: string;
  contentAr: string;
  contentEn: string;
}

const DEFAULT_PAGES: PageEntry[] = [
  {
    slug: 'about-us',
    nameAr: 'من نحن',
    nameEn: 'About Us',
    contentAr: 'جيفورا هو براند هدايا مصري راقي متخصص في تصميم بوكسات الهدايا المنسقة والهدايا المحفورة والمطبوعة بأعلى درجات الفخامة والإتقان.',
    contentEn: 'Givora is an upscale Egyptian gift brand specializing in curated luxury gift boxes and personalized gifts crafted with utmost elegance.',
  },
  {
    slug: 'contact-us',
    nameAr: 'تواصل معنا',
    nameEn: 'Contact Us',
    contentAr: 'فريق خدمة عملاء جيفورا متاح يومياً لمساعدتك في اختيار وتخصيص هديتك عبر الواتساب والمكالمات على الرقم 01026027582.',
    contentEn: 'The Givora customer care team is available daily to assist with gift curation via WhatsApp and phone at +201026027582.',
  },
  {
    slug: 'faq',
    nameAr: 'الأسئلة الشائعة',
    nameEn: 'FAQ',
    contentAr: 'هل يمكن إخفاء الأسعار عند التوصيل للمستلم؟ نعم بكل تأكيد، نوفر خيار إخفاء السعر عند إتمام الطلب لتصل الهدية مغلفة بدون أي بيانات مالية.',
    contentEn: 'Can I hide prices from the recipient? Absolutely, toggle the hide price option at checkout and the order arrives without pricing.',
  },
  {
    slug: 'privacy-policy',
    nameAr: 'سياسة الخصوصية',
    nameEn: 'Privacy Policy',
    contentAr: 'نلتزم التزاماً كاملاً بحماية خصوصية بيانات عملائنا وبيانات مستلمي الهدايا وتشفير كافة العمليات والمعلومات الشخصية.',
    contentEn: 'We are strictly committed to safeguarding your personal data and gift recipient privacy with high security encryption.',
  },
  {
    slug: 'terms-and-conditions',
    nameAr: 'الشروط والأحكام',
    nameEn: 'Terms & Conditions',
    contentAr: 'تخضع جميع الطلبات والخدمات المقدمة للشروط والأنظمة التجارية المعمول بها لضمان أعلى معايير الجودة ورضا العملاء.',
    contentEn: 'All orders and services are governed by consumer protection standards to ensure the highest quality experience.',
  },
  {
    slug: 'shipping-policy',
    nameAr: 'سياسة الشحن',
    nameEn: 'Shipping Policy',
    contentAr: 'نوصل لجميع محافظات مصر الـ 27 خلال 24 إلى 48 ساعة فقط، مع شحن مجاني لكافة الطلبات فوق 1000 جنيه مصري.',
    contentEn: 'We deliver express across all 27 Egyptian governorates within 24-48 hours, with free shipping on orders over 1000 EGP.',
  },
  {
    slug: 'returns-policy',
    nameAr: 'سياسة الإرجاع',
    nameEn: 'Returns Policy',
    contentAr: 'نظراً لأن هدايانا مجهزة ومخصصة بالاسم والصورة حسب طلبك، يتم قبول الإرجاع والاستبدال الفوري في حالة وجود أي عيب مصنعي أو خطأ في التنفيذ.',
    contentEn: 'Due to custom personalized craftsmanship, returns and instant replacements are guaranteed for manufacturing flaws or execution errors.',
  },
];

export default function AdminPagesManager() {
  const isAr = true;
  const locale: Locale = 'ar';
  const [pages, setPages] = useState<PageEntry[]>(DEFAULT_PAGES);
  const [selectedSlug, setSelectedSlug] = useState<string>('about-us');
  const [contentAr, setContentAr] = useState(DEFAULT_PAGES[0].contentAr);
  const [contentEn, setContentEn] = useState(DEFAULT_PAGES[0].contentEn);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  useEffect(() => {
    async function loadPages() {
      setIsLoading(true);
      try {
        const snap = await getDocs(collection(db, 'website_pages'));
        if (!snap.empty) {
          const map: Record<string, { contentAr: string; contentEn: string }> = {};
          snap.forEach((d) => {
            map[d.id] = d.data() as any;
          });
          const merged = DEFAULT_PAGES.map((p) => ({
            ...p,
            contentAr: map[p.slug]?.contentAr || p.contentAr,
            contentEn: map[p.slug]?.contentEn || p.contentEn,
          }));
          setPages(merged);
          setContentAr(merged[0].contentAr);
          setContentEn(merged[0].contentEn);
        }
      } catch (err) {
        console.warn('Error loading website pages from Firestore:', err);
      } finally {
        setIsLoading(false);
      }
    }
    loadPages();
  }, []);

  const handleSelect = (p: PageEntry) => {
    setSelectedSlug(p.slug);
    setContentAr(p.contentAr);
    setContentEn(p.contentEn);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      let finalEn = contentEn;
      try {
        const res = await fetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: contentAr.trim(), from: 'ar', to: 'en' }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.translatedText) finalEn = data.translatedText;
        }
      } catch (_) {}

      await setDoc(doc(db, 'website_pages', selectedSlug), {
        slug: selectedSlug,
        contentAr,
        contentEn: finalEn,
        updatedAt: new Date().toISOString(),
      });
      setContentEn(finalEn);
      setPages(pages.map((p) => (p.slug === selectedSlug ? { ...p, contentAr, contentEn: finalEn } : p)));
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 2500);
    } catch (err) {
      console.error('Failed to save page content:', err);
    } finally {
      setIsSaving(false);
    }
  };

  const currentPage = pages.find((p) => p.slug === selectedSlug) || pages[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-[var(--border-color)]">
        <div>
          <h1 className="text-2xl font-light text-[var(--text-main)]" style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}>
            {isAr ? 'إدارة صفحات ومحتوى الموقع (CMS)' : 'Website Pages (CMS)'}
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {isAr
              ? 'تعديل وحفظ محتوى الصفحات الثابتة (من نحن، السياسات، الأسئلة الشائعة) مباشرة في قاعدة البيانات المركزية'
              : 'Edit static legal and informational page contents persisted directly in central database'}
          </p>
        </div>
        {savedSuccess && (
          <span className="text-xs text-emerald-600 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1.5 rounded font-medium flex items-center gap-1.5 animate-in fade-in">
            <Check className="h-3.5 w-3.5" />
            {isAr ? 'تم حفظ التعديلات بنجاح' : 'Changes saved successfully'}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        {/* Pages Menu */}
        <div className="bg-[var(--card-bg)] p-3 rounded-sm border border-[var(--border-color)] space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] px-3 py-2">
            {isAr ? 'قائمة الصفحات' : 'Pages List'}
          </p>
          {pages.map((p) => (
            <button
              key={p.slug}
              type="button"
              onClick={() => handleSelect(p)}
              className={`w-full text-start px-3 py-2.5 rounded-sm text-xs font-medium transition-colors flex items-center justify-between ${
                selectedSlug === p.slug
                  ? 'bg-black text-white dark:bg-white dark:text-black font-semibold'
                  : 'text-[var(--text-main)] hover:bg-[var(--bg-secondary)]'
              }`}
            >
              <span>{isAr ? p.nameAr : p.nameEn}</span>
              <FileText className="h-3.5 w-3.5 opacity-60" />
            </button>
          ))}
        </div>

        {/* Editor Form */}
        <div className="md:col-span-3 bg-[var(--card-bg)] p-6 rounded-sm border border-[var(--border-color)]">
          <div className="flex items-center justify-between pb-4 mb-5 border-b border-[var(--border-color)]">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-main)]">
                {isAr ? currentPage.nameAr : currentPage.nameEn}
              </h2>
              <span className="text-xs font-mono text-[var(--text-secondary)]">/{selectedSlug}</span>
            </div>
          </div>

          {isLoading ? (
            <div className="py-20 flex justify-center items-center">
              <div className="w-8 h-8 border-2 border-black dark:border-white border-t-transparent animate-spin rounded-full" />
            </div>
          ) : (
            <form onSubmit={handleSave} className="space-y-5">
              <Textarea
                label={isAr ? 'محتوى الصفحة (بالعربية فقط)' : 'Content (Arabic)'}
                value={contentAr}
                onChange={(e) => setContentAr(e.target.value)}
                rows={8}
                required
                hint="اكتب محتوى الصفحة بالعربية فقط، وسيقوم النظام بترجمتها تلقائياً للإنجليزية فور الضغط على حفظ."
              />

              {contentEn && (
                <div className="p-3 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-sm">
                  <p className="text-[11px] font-semibold text-neutral-500 mb-1">الترجمة الإنجليزية المحفوظة في الموقع (English Version):</p>
                  <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed font-sans" dir="ltr">{contentEn}</p>
                </div>
              )}

              <div className="pt-2">
                <Button type="submit" isLoading={isSaving} leftIcon={<Check className="h-4 w-4" />}>
                  {isAr ? 'حفظ وترجمة تلقائية' : 'Save & Translate'}
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
