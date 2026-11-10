'use client';
import { useState, useRef } from 'react';
import Image from 'next/image';
import { UploadCloud, CheckCircle2, AlertCircle, X, Loader2, FileImage } from 'lucide-react';
import { uploadToImageKit } from '@/lib/imagekit/service';
import type { Locale } from '@/types';

interface ReceiptUploaderProps {
  locale: Locale;
  onUploadSuccess: (receipt: { url: string; fileId: string; fileName: string; size: number }) => void;
  onRemove: () => void;
  required?: boolean;
}

export function ReceiptUploader({
  locale,
  onUploadSuccess,
  onRemove,
  required = false,
}: ReceiptUploaderProps) {
  const isAr = locale === 'ar';
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [uploadedReceipt, setUploadedReceipt] = useState<{
    url: string;
    fileId: string;
    fileName: string;
    size: number;
  } | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setErrorMessage('');

    // Validate type
    const validTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/jpg'];
    if (!validTypes.includes(file.type)) {
      setErrorMessage(
        isAr
          ? 'صيغة الملف غير مدعومة. يرجى رفع صورة بصيغة JPG أو PNG أو WEBP.'
          : 'Unsupported file format. Please upload JPG, PNG, or WEBP.'
      );
      return;
    }

    // Validate size (max 6MB)
    if (file.size > 6 * 1024 * 1024) {
      setErrorMessage(
        isAr
          ? 'حجم الصورة كبير جداً. الحد الأقصى المسموح به 6 ميجابايت.'
          : 'File size too large. Maximum allowed size is 6MB.'
      );
      return;
    }

    setIsUploading(true);
    try {
      const sanitizedName = `receipt_${Date.now()}_${file.name.replace(/[^a-zA-Z0-9.-]/g, '_')}`;
      const res = await uploadToImageKit(file, '/givora/receipts', sanitizedName);
      const receiptData = {
        url: res.url,
        fileId: res.fileId,
        fileName: file.name,
        size: file.size,
      };
      setUploadedReceipt(receiptData);
      onUploadSuccess(receiptData);
    } catch (err) {
      console.error('Receipt upload failed:', err);
      setErrorMessage(
        isAr
          ? 'تعذر رفع صورة الإيصال. يرجى التحقق من الاتصال وإعادة المحاولة.'
          : 'Failed to upload receipt. Please check connection and try again.'
      );
    } finally {
      setIsUploading(false);
    }
  };

  const handleRemove = () => {
    setUploadedReceipt(null);
    setErrorMessage('');
    if (fileInputRef.current) fileInputRef.current.value = '';
    onRemove();
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <label className="text-xs font-bold uppercase tracking-wider text-[var(--text-main)] flex items-center gap-1.5">
          <FileImage className="h-4 w-4" />
          <span>{isAr ? 'صورة إيصال أو سكرين شوت التحويل' : 'Transfer Receipt Screenshot'}</span>
          {required && <span className="text-red-500">*</span>}
        </label>
        <span className="text-[11px] text-[var(--text-secondary)]">JPG, PNG, WEBP (Max 6MB)</span>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/jpg"
        onChange={handleFileChange}
        className="hidden"
      />

      {uploadedReceipt ? (
        <div className="p-3.5 rounded-sm border border-emerald-300 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/20 flex items-center justify-between gap-3 transition-all">
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative w-12 h-12 rounded-sm overflow-hidden border border-emerald-200 dark:border-emerald-800 flex-shrink-0 bg-white">
              <Image
                src={uploadedReceipt.url}
                alt="Receipt preview"
                fill
                className="object-cover"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5 flex-shrink-0" />
                <span className="truncate">{isAr ? 'تم رفع الإيصال بنجاح' : 'Receipt uploaded successfully'}</span>
              </div>
              <p className="text-[11px] text-[var(--text-secondary)] truncate font-mono mt-0.5">
                {uploadedReceipt.fileName}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleRemove}
            className="p-1.5 rounded-xs text-neutral-400 hover:text-red-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
            title={isAr ? 'حذف واستبدال الصورة' : 'Remove receipt'}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isUploading}
          className="w-full border-2 border-dashed border-[var(--border-color)] hover:border-black dark:hover:border-white rounded-sm p-6 flex flex-col items-center justify-center text-center bg-[var(--card-bg)] hover:bg-[var(--bg-secondary)] transition-all cursor-pointer group disabled:opacity-50"
        >
          {isUploading ? (
            <div className="flex flex-col items-center gap-2 py-2">
              <Loader2 className="h-6 w-6 animate-spin text-[var(--text-main)]" />
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                {isAr ? 'جاري رفع الإيصال إلى ImageKit...' : 'Uploading receipt...'}
              </span>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <div className="w-10 h-10 rounded-full bg-[var(--bg-secondary)] border border-[var(--border-color)] flex items-center justify-center text-[var(--text-main)] group-hover:scale-105 transition-transform">
                <UploadCloud className="h-5 w-5" />
              </div>
              <p className="text-xs font-bold text-[var(--text-main)]">
                {isAr ? 'اضغط هنا لرفع سكرين شوت أو صورة الإيصال' : 'Click to upload receipt screenshot'}
              </p>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {isAr
                  ? 'صورة واضحة من تطبيق إنستاباي أو المحفظة توضح رقم العملية والمبلغ'
                  : 'Clear image showing transfer reference and amount'}
              </p>
            </div>
          )}
        </button>
      )}

      {errorMessage && (
        <div className="p-2.5 rounded-xs bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 text-xs flex items-center gap-2">
          <AlertCircle className="h-4 w-4 flex-shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}
    </div>
  );
}
