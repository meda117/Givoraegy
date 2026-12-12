'use client';
import { useState, useEffect } from 'react';
import { useLocale } from 'next-intl';
import { Globe, Check } from 'lucide-react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { adminClientDb as db } from '@/lib/firebase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { getCachedData, setCachedData, invalidateCache } from '@/lib/cache/admin-cache';
import type { Locale } from '@/types';

interface SeoData {
  metaTitleAr: string;
  metaTitleEn: string;
  metaDescAr: string;
  metaDescEn: string;
  keywords: string;
  ogImage: string;
}

const CACHE_KEY = 'admin_seo_settings';

export default function AdminSEOPage() {
  const locale = (useLocale() === 'en' ? 'en' : 'ar') as Locale;
  const isAr = locale === 'ar';
  const cached = getCachedData<SeoData>(CACHE_KEY);

  const [metaTitleAr, setMetaTitleAr] = useState(cached?.metaTitleAr || 'جيفورا | متجر المنتجات التريندي المتنوعة وبوكسات الهدايا');
  const [metaTitleEn, setMetaTitleEn] = useState(cached?.metaTitleEn || 'Givora | Trendy Products & Curated Gift Boxes');
  const [metaDescAr, setMetaDescAr] = useState(cached?.metaDescAr || 'متجر جيفورا في مصر: تشكيلة واسعة ومتجددة من أجدد المنتجات التريندي والمميزة بالإضافة لقسم بوكسات الهدايا بتوصيل سريع لجميع المحافظات.');
  const [metaDescEn, setMetaDescEn] = useState(cached?.metaDescEn || 'Discover a wide, curated selection of the latest trendy products and signature gift boxes with fast delivery across Egypt.');
  const [keywords, setKeywords] = useState(cached?.keywords || 'جيفورا, givora, منتجات تريندي, تسوق أونلاين مصر, متجر إلكتروني مصر, بوكسات هدايا');
  const [ogImage, setOgImage] = useState(cached?.ogImage || 'https://ik.imagekit.io/0dvd2f7nv/givora/og-cover.jpg');

  const [isLoading, setIsLoading] = useState(!cached);
  const [isSaving, setIsSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  useEffect(() => {
    async function loadSEO(isBackground = false) {
      if (!isBackground && !cached) setIsLoading(true);
      try {
        const snap = await getDoc(doc(db, 'website_settings', 'seo'));
        if (snap.exists()) {
          const data = snap.data();
          const seo: SeoData = {
            metaTitleAr: data.metaTitleAr || 'جيفورا | متجر الهدايا وتنسيق البوكسات',
            metaTitleEn: data.metaTitleEn || 'Givora | Curated Gift Boxes & Personalized Gifts',
            metaDescAr: data.metaDescAr || '',
            metaDescEn: data.metaDescEn || '',
            keywords: data.keywords || '',
            ogImage: data.ogImage || '',
          };
          if (data.metaTitleAr) setMetaTitleAr(data.metaTitleAr);
          if (data.metaTitleEn) setMetaTitleEn(data.metaTitleEn);
          if (data.metaDescAr) setMetaDescAr(data.metaDescAr);
          if (data.metaDescEn) setMetaDescEn(data.metaDescEn);
          if (data.keywords) setKeywords(data.keywords);
          if (data.ogImage) setOgImage(data.ogImage);
          setCachedData(CACHE_KEY, seo);
        }
      } catch (err) {
        console.warn('Failed to load SEO settings from Firestore:', err);
      } finally {
        setIsLoading(false);
      }
    }
    loadSEO(!!cached);
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      let finalTitleEn = metaTitleEn;
      let finalDescEn = metaDescEn;
      try {
        const [resTitle, resDesc] = await Promise.all([
          fetch('/api/translate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: metaTitleAr.trim(), from: 'ar', to: 'en' }),
          }),
          fetch('/api/translate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: metaDescAr.trim(), from: 'ar', to: 'en' }),
          }),
        ]);
        if (resTitle.ok) {
          const dataT = await resTitle.json();
          if (dataT.translatedText) finalTitleEn = dataT.translatedText;
        }
        if (resDesc.ok) {
          const dataD = await resDesc.json();
          if (dataD.translatedText) finalDescEn = dataD.translatedText;
        }
      } catch (_) {}

      await setDoc(doc(db, 'website_settings', 'seo'), {
        metaTitleAr,
        metaTitleEn: finalTitleEn,
        metaDescAr,
        metaDescEn: finalDescEn,
        keywords,
        ogImage,
        updatedAt: new Date().toISOString(),
      });
      setMetaTitleEn(finalTitleEn);
      setMetaDescEn(finalDescEn);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 2500);
    } catch (err) {
      console.error('Failed to save SEO settings:', err);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-[var(--border-color)]">
        <div>
          <h1 className="text-2xl font-light text-[var(--text-main)]" style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}>
            {isAr ? 'إدارة تحسين محركات البحث (SEO)' : 'SEO Management'}
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {isAr
              ? 'ضبط العناوين والأوصاف الترويجية وصور المشاركة مع حفظها مباشرة في قاعدة البيانات المركزية'
              : 'Configure multilingual titles, meta descriptions, and OpenGraph social previews'}
          </p>
        </div>
        {savedSuccess && (
          <span className="text-xs text-emerald-600 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1.5 rounded font-medium flex items-center gap-1.5 animate-in fade-in">
            <Check className="h-3.5 w-3.5" /> {isAr ? 'تم حفظ إعدادات SEO بنجاح' : 'Saved successfully'}
          </span>
        )}
      </div>

      {isLoading ? (
        <div className="py-20 flex justify-center items-center">
          <div className="w-8 h-8 border-2 border-black dark:border-white border-t-transparent animate-spin rounded-full" />
        </div>
      ) : (
        <form onSubmit={handleSave} className="bg-[var(--card-bg)] p-6 rounded-sm border border-[var(--border-color)] space-y-5">
          <h2 className="text-sm font-semibold text-[var(--text-main)] border-b border-[var(--border-color)] pb-3">
            {isAr ? 'بيانات الميتا الرئيسية للمتجر' : 'Global Meta Tags'}
          </h2>

          <div className="space-y-4">
            <Input
              label={isAr ? 'عنوان المتجر في جوجل ومحركات البحث (بالعربية فقط)' : 'SEO Title (Arabic)'}
              value={metaTitleAr}
              onChange={(e) => setMetaTitleAr(e.target.value)}
              required
              hint={
                isAr
                  ? 'سيتم ترجمة العنوان للإنجليزية وحفظه تلقائياً لنتائج البحث باللغة الإنجليزية'
                  : 'Automatically translated to English and saved for English search results'
              }
            />
            {metaTitleEn && (
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 -mt-2 ps-1">
                {isAr ? 'العنوان بالإنجليزية:' : 'English Title:'}{' '}
                <span className="font-mono" dir="ltr">{metaTitleEn}</span>
              </p>
            )}
            <Textarea
              label={isAr ? 'وصف المتجر الترويجي في نتائج البحث (بالعربية فقط)' : 'Meta Description (Arabic)'}
              value={metaDescAr}
              onChange={(e) => setMetaDescAr(e.target.value)}
              rows={3}
              required
              hint={
                isAr
                  ? 'اكتب وصف المتجر بالعربية فقط، وسيقوم النظام بتوليد النسخة الإنجليزية تلقائياً'
                  : 'Write the Arabic store description; the English version is generated automatically'
              }
            />
            {metaDescEn && (
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 -mt-2 ps-1 leading-relaxed">
                {isAr ? 'الوصف بالإنجليزية:' : 'English Description:'}{' '}
                <span className="font-sans" dir="ltr">{metaDescEn}</span>
              </p>
            )}
            <Input
              label={isAr ? 'الكلمات المفتاحية (مفصولة بفواصل)' : 'Keywords (comma-separated)'}
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
            />
            <Input
              label={isAr ? 'رابط صورة المشاركة على شبكات التواصل (ImageKit URL)' : 'OG Social Share Image URL'}
              value={ogImage}
              onChange={(e) => setOgImage(e.target.value)}
              dir="ltr"
            />
          </div>

          <Button type="submit" isLoading={isSaving} leftIcon={<Check className="h-4 w-4" />}>
            {isAr ? 'حفظ إعدادات SEO' : 'Save SEO Settings'}
          </Button>
        </form>
      )}

      {/* Google Preview */}
      <div className="bg-[var(--card-bg)] p-6 rounded-sm border border-[var(--border-color)] space-y-3">
        <h3 className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
          {isAr ? 'معاينة النتيجة في بحث جوجل' : 'Google Search Preview'}
        </h3>
        <div className="p-4 bg-[var(--bg-secondary)] rounded border border-[var(--border-color)] max-w-lg">
          <p className="text-xs text-[var(--text-secondary)] font-mono" dir="ltr">https://givora.com</p>
          <p className="text-blue-600 dark:text-blue-400 hover:underline text-base font-medium mt-1 cursor-pointer">
            {isAr ? metaTitleAr : metaTitleEn || metaTitleAr}
          </p>
          <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
            {isAr ? metaDescAr : metaDescEn || metaDescAr}
          </p>
        </div>
      </div>
    </div>
  );
}
