'use client';
import { useState, useRef } from 'react';
import { useLocale } from 'next-intl';
import { UploadCloud, AlertCircle, X, Film, Image as ImageIcon, Loader2 } from 'lucide-react';
import { uploadToImageKit } from '@/lib/imagekit/service';
import type { Locale } from '@/types';

export interface UploadedMediaItem {
  url: string;
  fileId: string;
  name: string;
  fileType?: string;
}

interface ImageKitUploaderProps {
  onUploadSuccess: (item: UploadedMediaItem) => void;
  folder?: string;
  accept?: string;
  maxSizeMB?: number;
  maxDimension?: number;
  multiple?: boolean;
  label?: string;
  hint?: string;
  className?: string;
  compact?: boolean;
}

export function ImageKitUploader({
  onUploadSuccess,
  folder = '/givora/products',
  accept = 'image/*,video/*',
  maxSizeMB = 50,
  maxDimension = 1600,
  multiple = false,
  label,
  hint,
  className = '',
  compact = false,
}: ImageKitUploaderProps) {
  const locale = (useLocale() === 'en' ? 'en' : 'ar') as Locale;
  const isAr = locale === 'ar';
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [recentUpload, setRecentUpload] = useState<UploadedMediaItem | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).slice(0, multiple ? 12 : 1);
    if (files.length === 0) return;

    setError(null);

    const oversized = files.find((f) => f.size > maxSizeMB * 1024 * 1024);
    if (oversized) {
      setError(
        isAr
          ? `حجم الملف "${oversized.name}" كبير جداً. الحد الأقصى المسموح به هو ${maxSizeMB} ميجابايت.`
          : `File "${oversized.name}" is too large. Maximum allowed size is ${maxSizeMB} MB.`
      );
      return;
    }

    setIsUploading(true);
    setUploadingCount(files.length);
    setUploadProgress(5);

    const progressMap = new Array(files.length).fill(0);
    const updateCombinedProgress = (idx: number, pct: number) => {
      progressMap[idx] = pct;
      const avg = Math.round(progressMap.reduce((a, b) => a + b, 0) / files.length);
      setUploadProgress(avg);
    };

    try {
      const results = await Promise.all(
        files.map(async (file, idx) => {
          const res = await uploadToImageKit(file, folder, file.name, {
            maxDimension,
            onProgress: (pct) => updateCombinedProgress(idx, pct),
          });
          const isVideo = file.type.startsWith('video/');
          const uploadedItem: UploadedMediaItem = {
            url: res.url,
            fileId: res.fileId,
            name: file.name,
            fileType: isVideo ? 'video' : 'image',
          };
          onUploadSuccess(uploadedItem);
          return uploadedItem;
        })
      );

      setUploadProgress(100);
      if (results.length > 0) {
        setRecentUpload(results[results.length - 1]);
      }

      setTimeout(() => {
        setIsUploading(false);
        setUploadProgress(null);
        setUploadingCount(0);
      }, 300);
    } catch (err: any) {
      console.error('Upload failed:', err);
      setError(
        err?.message ||
          (isAr
            ? 'فشل رفع الملف إلى ImageKit. جرب مرة تانية.'
            : 'Failed to upload file to ImageKit. Please try again.')
      );
      setIsUploading(false);
      setUploadProgress(null);
      setUploadingCount(0);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFiles(e.dataTransfer.files);
    }
  };

  return (
    <div className={`space-y-2 ${className}`}>
      {label && (
        <label className="text-xs font-bold text-[var(--text-main)] block">
          {label}
        </label>
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        onClick={() => !isUploading && fileInputRef.current?.click()}
        className={`relative border border-dashed rounded-sm ${compact ? 'p-3.5' : 'p-5 sm:p-6'} text-center transition-all cursor-pointer select-none ${
          isDragging
            ? 'border-[var(--text-main)] bg-[var(--bg-secondary)] scale-[0.99]'
            : 'border-[var(--border-color)] bg-[var(--card-bg)] hover:border-[var(--text-muted)] hover:bg-[var(--bg-secondary)]'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              handleFiles(e.target.files);
              e.target.value = '';
            }
          }}
          className="hidden"
        />

        {isUploading ? (
          <div className="flex flex-col items-center justify-center py-2 space-y-2.5">
            <Loader2 className="h-6 w-6 text-[var(--text-main)] animate-spin" />
            <p className="text-xs font-bold text-[var(--text-main)]">
              {uploadingCount > 1
                ? isAr
                  ? `جاري ضغط ورفع ${uploadingCount} صور بالتوازي... (${uploadProgress ?? 0}%)`
                  : `Compressing & uploading ${uploadingCount} files... (${uploadProgress ?? 0}%)`
                : isAr
                ? `جاري الضغط والرفع السريع... (${uploadProgress ?? 0}%)`
                : `Compressing & uploading... (${uploadProgress ?? 0}%)`}
            </p>
            {uploadProgress !== null && (
              <div className="w-48 max-w-full h-1.5 bg-[var(--border-color)] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[var(--text-main)] transition-all duration-150"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-1 space-y-2">
            <div className="w-10 h-10 rounded-full bg-[var(--bg-secondary)] border border-[var(--border-color)] flex items-center justify-center text-[var(--text-main)]">
              <UploadCloud className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-bold text-[var(--text-main)]">
                {multiple
                  ? isAr
                    ? 'اضغط لاختيار صورة أو عدة صور دفعة واحدة، أو اسحبها هنا'
                    : 'Click to select one or more files, or drag & drop here'
                  : isAr
                  ? 'اضغط لاختيار صورة، أو اسحب الملف وأفلته هنا'
                  : 'Click to select a file, or drag & drop it here'}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                {hint ||
                  (isAr
                    ? 'ضغط تلقائي سريع ورفع مباشر على ImageKit بدون فقدان الجودة'
                    : 'Fast automatic compression and direct upload to ImageKit without quality loss')}
              </p>
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="p-2.5 rounded-sm bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 text-xs flex items-center gap-2">
          <AlertCircle className="h-4 w-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {recentUpload && !isUploading && !compact && (
        <div className="flex items-center justify-between gap-2 p-2 rounded-sm bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs">
          <div className="flex items-center gap-2 min-w-0">
            {recentUpload.fileType === 'video' ? (
              <Film className="h-4 w-4 text-[var(--text-main)] flex-shrink-0" />
            ) : (
              <ImageIcon className="h-4 w-4 text-[var(--text-main)] flex-shrink-0" />
            )}
            <span className="truncate text-[var(--text-main)] font-medium">
              {recentUpload.name}
            </span>
            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold flex-shrink-0">
              {isAr ? 'تم الرفع' : 'Uploaded'}
            </span>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setRecentUpload(null);
            }}
            className="text-[var(--text-muted)] hover:text-red-500 p-1 flex-shrink-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
