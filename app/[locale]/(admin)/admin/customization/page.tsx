'use client';
import { useState, useEffect } from 'react';
import { useLocale } from 'next-intl';
import { Plus, Trash2, SlidersHorizontal } from 'lucide-react';
import { collection, getDocs, doc, setDoc, deleteDoc } from 'firebase/firestore';
import { adminClientDb as db } from '@/lib/firebase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { getCachedData, setCachedData, invalidateCache } from '@/lib/cache/admin-cache';
import type { Locale, CustomFieldType, CustomizationField } from '@/types';

const CACHE_KEY = 'admin_customization_fields';

export default function AdminCustomizationPage() {
  const locale = (useLocale() === 'en' ? 'en' : 'ar') as Locale;
  const isAr = locale === 'ar';
  const cached = getCachedData<CustomizationField[]>(CACHE_KEY);
  const [fields, setFields] = useState<CustomizationField[]>(cached || []);
  const [isLoading, setIsLoading] = useState(!cached);
  const [isSaving, setIsSaving] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);

  const [labelAr, setLabelAr] = useState('');
  const [fieldType, setFieldType] = useState<CustomFieldType>('text');
  const [isRequired, setIsRequired] = useState(true);
  const [priceModifier, setPriceModifier] = useState('');

  const loadFields = async (isBackground = false) => {
    if (!isBackground && !cached) setIsLoading(true);
    try {
      const snap = await getDocs(collection(db, 'customization_fields'));
      const loaded: CustomizationField[] = [];
      snap.forEach((docSnap) => {
        loaded.push({ id: docSnap.id, ...(docSnap.data() as any) });
      });
      loaded.sort((a, b) => (a.order || 0) - (b.order || 0));
      setFields(loaded);
      setCachedData(CACHE_KEY, loaded);
    } catch (err) {
      console.error('Failed to load customization fields:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadFields(!!cached);
  }, []);

  const handleAddField = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!labelAr.trim()) return;
    setIsSaving(true);
    try {
      let finalEn = labelAr.trim();
      try {
        const res = await fetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: labelAr.trim(), from: 'ar', to: 'en' }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.translatedText) finalEn = data.translatedText;
        }
      } catch (_) {}

      const newId = `f_${Date.now()}`;
      const newF: CustomizationField = {
        id: newId,
        type: fieldType,
        label: { ar: labelAr.trim(), en: finalEn },
        isRequired,
        order: fields.length + 1,
        priceModifier: priceModifier ? parseFloat(priceModifier) : undefined,
      };

      await setDoc(doc(db, 'customization_fields', newId), newF);
      setFields([...fields, newF]);
      invalidateCache(CACHE_KEY);
      setLabelAr('');
      setPriceModifier('');
      setShowAddModal(false);
    } catch (err) {
      console.error('Failed to save customization field:', err);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm(isAr ? 'هل أنت متأكد من حذف هذا الحقل؟' : 'Are you sure you want to delete this field?')) return;
    try {
      await deleteDoc(doc(db, 'customization_fields', id));
      invalidateCache(CACHE_KEY);
      setFields(fields.filter((x) => x.id !== id));
    } catch (err) {
      console.error('Failed to delete field:', err);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-[var(--border-color)]">
        <div>
          <h1 className="text-2xl font-light text-[var(--text-main)]" style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}>
            {isAr ? 'مدير نماذج التخصيص' : 'Customization Form Builder'}
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {isAr
              ? 'صمم حقول التخصيص للمنتجات (حفر الاسم، رفع الصور، التواريخ، الرسوم الإضافية بالجنيه المصري) - الترجمة للإنجليزية تتم تلقائياً'
              : 'Configure custom fields (name engraving, image uploads, dates, price modifiers) - Auto-translated'}
          </p>
        </div>
        <Button onClick={() => setShowAddModal(true)} leftIcon={<Plus className="h-4 w-4" />}>
          {isAr ? 'إضافة حقل جديد' : 'Add Custom Field'}
        </Button>
      </div>

      {showAddModal && (
        <div className="bg-[var(--card-bg)] p-6 border border-[var(--border-color)] rounded-sm shadow-md space-y-4 max-w-xl">
          <h2 className="text-sm font-semibold text-[var(--text-main)] border-b border-[var(--border-color)] pb-3 flex items-center justify-between">
            <span>{isAr ? 'إضافة حقل تخصيص جديد' : 'Add New Custom Field'}</span>
            <span className="text-[11px] font-normal text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 px-2 py-0.5 rounded-full">
              {isAr ? 'ترجمة إنجليزية تلقائية' : 'Auto-translated to English'}
            </span>
          </h2>
          <form onSubmit={handleAddField} className="space-y-4">
            <Input
              label={isAr ? 'عنوان الحقل (بالعربية فقط)' : 'Field Label (Arabic)'}
              placeholder={
                isAr
                  ? 'مثال: الاسم المراد حفره بالليزر أو رسالة الإهداء'
                  : 'e.g. Name for laser engraving or gift message'
              }
              value={labelAr}
              onChange={(e) => setLabelAr(e.target.value)}
              required
              hint={
                isAr
                  ? 'سيتم ترجمة العنوان للإنجليزية وحفظه تلقائياً في قاعدة البيانات'
                  : 'The label will be automatically translated to English and saved'
              }
            />
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-[var(--text-main)]">
                  {isAr ? 'نوع الحقل' : 'Field Type'}
                </label>
                <select
                  value={fieldType}
                  onChange={(e) => setFieldType(e.target.value as CustomFieldType)}
                  className="h-11 rounded-sm border border-[var(--border-color)] px-3 text-xs bg-[var(--bg-main)] text-[var(--text-main)] focus:outline-none"
                >
                  <option value="text">{isAr ? 'نص قصير' : 'Short Text'}</option>
                  <option value="textarea">{isAr ? 'نص طويل / رسالة' : 'Long Text'}</option>
                  <option value="image_upload">{isAr ? 'رفع صورة' : 'Image Upload'}</option>
                  <option value="date">{isAr ? 'تاريخ' : 'Date'}</option>
                  <option value="dropdown">{isAr ? 'قائمة منسدلة' : 'Dropdown'}</option>
                  <option value="checkbox">{isAr ? 'اختيار' : 'Checkbox'}</option>
                </select>
              </div>
              <Input
                label={isAr ? 'رسوم إضافية (اختياري ج.م)' : 'Extra Price (Optional EGP)'}
                type="number"
                placeholder="0"
                value={priceModifier}
                onChange={(e) => setPriceModifier(e.target.value)}
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-[var(--text-main)] pt-1 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isRequired}
                onChange={(e) => setIsRequired(e.target.checked)}
                className="accent-[var(--text-main)] rounded"
              />
              <span>{isAr ? 'هذا الحقل إجباري لإتمام الطلب' : 'Required field'}</span>
            </label>
            <div className="flex gap-2 pt-3">
              <Button type="submit" isLoading={isSaving}>{isAr ? 'حفظ الحقل وتفعيله' : 'Save & Activate Field'}</Button>
              <Button type="button" variant="outline" onClick={() => setShowAddModal(false)}>
                {isAr ? 'إلغاء' : 'Cancel'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Fields List */}
      <div className="bg-[var(--card-bg)] rounded-sm border border-[var(--border-color)] overflow-hidden">
        {isLoading ? (
          <div className="p-16 flex justify-center items-center">
            <div className="w-8 h-8 border-2 border-black dark:border-white border-t-transparent animate-spin rounded-full" />
          </div>
        ) : fields.length > 0 ? (
          <table className="admin-table w-full text-start">
            <thead>
              <tr>
                <th>{isAr ? 'عنوان الحقل' : 'Field Label'}</th>
                <th>{isAr ? 'النوع' : 'Type'}</th>
                <th>{isAr ? 'الحالة' : 'Required'}</th>
                <th>{isAr ? 'السعر الإضافي' : 'Extra Price'}</th>
                <th>{isAr ? 'الترتيب' : 'Order'}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {fields.map((f) => (
                <tr key={f.id}>
                  <td>
                    <div>
                      <p className="font-medium text-[var(--text-main)]">{f.label[locale] || f.label.ar}</p>
                      <p className="text-xs text-[var(--text-secondary)]">{isAr ? f.label.en : f.label.ar}</p>
                    </div>
                  </td>
                  <td>
                    <Badge variant="default">
                      {f.type === 'text'
                        ? isAr ? 'نص' : 'Text'
                        : f.type === 'textarea'
                        ? isAr ? 'نص طويل' : 'Long Text'
                        : f.type === 'image_upload'
                        ? isAr ? 'صورة' : 'Image'
                        : f.type === 'date'
                        ? isAr ? 'تاريخ' : 'Date'
                        : f.type === 'dropdown'
                        ? isAr ? 'قائمة منسدلة' : 'Dropdown'
                        : f.type === 'checkbox'
                        ? isAr ? 'اختيار' : 'Checkbox'
                        : f.type}
                    </Badge>
                  </td>
                  <td>
                    <span
                      className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${
                        f.isRequired ? 'bg-red-500/10 text-red-600 dark:text-red-400' : 'bg-neutral-500/10 text-[var(--text-secondary)]'
                      }`}
                    >
                      {f.isRequired ? (isAr ? 'مطلوب' : 'Required') : (isAr ? 'اختياري' : 'Optional')}
                    </span>
                  </td>
                  <td className="font-medium text-[var(--text-main)]">
                    {f.priceModifier ? `+${f.priceModifier} ${isAr ? 'ج.م' : 'EGP'}` : isAr ? 'مجاني' : 'Free'}
                  </td>
                  <td className="text-[var(--text-secondary)]">{f.order}</td>
                  <td>
                    <button
                      onClick={() => handleDelete(f.id)}
                      className="p-1.5 text-[var(--text-secondary)] hover:text-red-500 rounded transition-colors"
                      aria-label={isAr ? 'حذف' : 'Delete'}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <EmptyState
            icon={<SlidersHorizontal className="h-8 w-8 text-[var(--text-secondary)]" />}
            title={isAr ? 'لا توجد حقول تخصيص بعد' : 'No customization fields yet'}
            description={
              isAr
                ? 'أضف حقول التخصيص الأولى لتمكين عملائك من تخصيص الهدايا (حفر الاسم، رفع الصور، اختيار التواريخ)'
                : 'Create your first custom field to let customers personalize gifts.'
            }
            action={
              <Button onClick={() => setShowAddModal(true)} leftIcon={<Plus className="h-4 w-4" />}>
                {isAr ? 'إضافة أول حقل' : 'Create First Field'}
              </Button>
            }
          />
        )}
      </div>
    </div>
  );
}
