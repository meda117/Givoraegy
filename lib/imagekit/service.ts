// ============================================================
// GIVORA — IMAGEKIT SERVICE
// Fast client-side image compression + direct CDN upload + proxy fallback
// ============================================================

export const IMAGEKIT_URL_ENDPOINT = process.env.NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT || '';

export interface ImageKitTransform {
  width?: number;
  height?: number;
  quality?: number;
  format?: 'auto' | 'webp' | 'avif' | 'jpg' | 'png';
  crop?: 'maintain_ratio' | 'force' | 'at_max' | 'at_least';
  focus?: 'auto' | 'face' | 'center' | 'top' | 'left' | 'bottom' | 'right';
  blur?: number;
  grayscale?: boolean;
  progressive?: boolean;
}

export function buildImageKitUrl(
  url: string,
  transforms: ImageKitTransform = {}
): string {
  if (!url) return '';
  if (!url.includes('ik.imagekit.io')) return url;

  const params: string[] = [];

  if (transforms.width) params.push(`w-${transforms.width}`);
  if (transforms.height) params.push(`h-${transforms.height}`);
  if (transforms.quality) params.push(`q-${transforms.quality}`);
  if (transforms.format) params.push(`f-${transforms.format}`);
  if (transforms.crop) params.push(`c-${transforms.crop}`);
  if (transforms.focus) params.push(`fo-${transforms.focus}`);
  if (transforms.blur) params.push(`bl-${transforms.blur}`);
  if (transforms.grayscale) params.push('e-grayscale');
  if (transforms.progressive) params.push('pr-true');

  if (params.length === 0) return url;

  const baseUrl = url.split('?')[0];
  return `${baseUrl}?tr=${params.join(',')}`;
}

export const imagekitPresets = {
  productThumbnail: (url: string) =>
    buildImageKitUrl(url, { width: 400, height: 400, crop: 'maintain_ratio', quality: 80, format: 'auto' }),
  productDetail: (url: string) =>
    buildImageKitUrl(url, { width: 800, height: 800, crop: 'maintain_ratio', quality: 85, format: 'auto' }),
  productZoom: (url: string) =>
    buildImageKitUrl(url, { width: 1200, height: 1200, crop: 'maintain_ratio', quality: 90, format: 'auto' }),
  heroBanner: (url: string) =>
    buildImageKitUrl(url, { width: 1920, height: 800, crop: 'force', quality: 85, format: 'auto' }),
  categoryCard: (url: string) =>
    buildImageKitUrl(url, { width: 600, height: 700, crop: 'force', focus: 'auto', quality: 80, format: 'auto' }),
  avatar: (url: string) =>
    buildImageKitUrl(url, { width: 100, height: 100, crop: 'force', focus: 'face', format: 'auto' }),
  ogImage: (url: string) =>
    buildImageKitUrl(url, { width: 1200, height: 630, crop: 'force', quality: 85, format: 'jpg' }),
  adminThumb: (url: string) =>
    buildImageKitUrl(url, { width: 80, height: 80, crop: 'force', quality: 70, format: 'auto' }),
};

export interface ImageKitAuthResponse {
  token: string;
  expire: number;
  signature: string;
  publicKey: string;
  urlEndpoint: string;
}

export async function getImageKitUploadAuth(): Promise<ImageKitAuthResponse> {
  const res = await fetch('/api/imagekit/auth', { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to get ImageKit upload authentication');
  return res.json();
}

export interface UploadOptions {
  maxDimension?: number;
  quality?: number;
  skipCompression?: boolean;
  onProgress?: (percent: number) => void;
}

/**
 * Fast client-side image compression using Canvas -> WebP (with JPEG fallback).
 * Shrinks 5-12MB phone photos down to ~100-250KB in ~100ms while preserving crisp quality.
 */
export async function compressImageFile(
  file: File,
  maxDimension = 1600,
  quality = 0.82
): Promise<File> {
  if (typeof window === 'undefined') return file;
  if (!file.type.startsWith('image/')) return file;
  // Skip SVG, GIF (animated), or already-tiny images (< 160 KB)
  if (
    file.type === 'image/svg+xml' ||
    file.type === 'image/gif' ||
    file.size < 160 * 1024
  ) {
    return file;
  }

  return new Promise<File>((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new window.Image();

    img.onload = () => {
      try {
        let { naturalWidth: w, naturalHeight: h } = img;
        if (w <= 0 || h <= 0) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }

        if (w > maxDimension || h > maxDimension) {
          if (w >= h) {
            h = Math.round((h * maxDimension) / w);
            w = maxDimension;
          } else {
            w = Math.round((w * maxDimension) / h);
            h = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, w, h);

        const baseName = file.name.replace(/\.[^/.]+$/, '') || 'image';

        // Prefer WebP for maximum speed & smallest size; fallback to JPEG
        const finishBlob = (blob: Blob | null, mime: string, ext: string) => {
          URL.revokeObjectURL(objectUrl);
          if (!blob || blob.size >= file.size * 0.95) {
            resolve(file);
            return;
          }
          resolve(new File([blob], `${baseName}.${ext}`, { type: mime, lastModified: Date.now() }));
        };

        canvas.toBlob(
          (webpBlob) => {
            if (webpBlob && webpBlob.type === 'image/webp' && webpBlob.size > 0) {
              finishBlob(webpBlob, 'image/webp', 'webp');
            } else {
              canvas.toBlob(
                (jpegBlob) => finishBlob(jpegBlob, 'image/jpeg', 'jpg'),
                'image/jpeg',
                quality
              );
            }
          },
          'image/webp',
          quality
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(file);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

function uploadDirectViaXHR(
  uploadForm: FormData,
  onProgress?: (percent: number) => void
): Promise<{ url: string; fileId: string; filePath: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', 'https://upload.imagekit.io/api/v1/files/upload', true);
    xhr.timeout = 45000;

    if (onProgress) {
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && e.total > 0) {
          const pct = Math.min(98, Math.round((e.loaded / e.total) * 100));
          onProgress(pct);
        }
      };
    }

    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300 && data.url) {
          onProgress?.(100);
          resolve({
            url: data.url,
            fileId: data.fileId,
            filePath: data.filePath,
          });
        } else {
          reject(new Error(data.message || `ImageKit upload error (${xhr.status})`));
        }
      } catch {
        reject(new Error('Invalid response from ImageKit'));
      }
    };

    xhr.onerror = () => reject(new Error('Direct network upload failed'));
    xhr.ontimeout = () => reject(new Error('Upload timed out'));

    xhr.send(uploadForm);
  });
}

/**
 * High-speed ImageKit uploader:
 * 1. Compresses large images client-side (WebP/JPEG) in ~100ms
 * 2. Uploads directly from browser to ImageKit CDN using signed auth token (no Vercel serverless hop)
 * 3. Automatically falls back to /api/imagekit/upload proxy if direct upload is blocked
 */
export async function uploadToImageKit(
  file: File,
  folder: string = '/givora',
  fileName?: string,
  options: UploadOptions = {}
): Promise<{ url: string; fileId: string; filePath: string }> {
  const { maxDimension = 1600, quality = 0.82, skipCompression = false, onProgress } = options;

  onProgress?.(5);
  const processedFile = skipCompression
    ? file
    : await compressImageFile(file, maxDimension, quality);

  const finalName = processedFile.name || fileName || file.name || `upload-${Date.now()}`;
  onProgress?.(12);

  // Fast path: direct browser -> ImageKit CDN upload
  try {
    const auth = await getImageKitUploadAuth();
    const directForm = new FormData();
    directForm.append('file', processedFile);
    directForm.append('fileName', finalName);
    directForm.append('folder', folder);
    directForm.append('publicKey', auth.publicKey);
    directForm.append('signature', auth.signature);
    directForm.append('expire', String(auth.expire));
    directForm.append('token', auth.token);
    directForm.append('useUniqueFileName', 'true');

    return await uploadDirectViaXHR(directForm, (pct) => {
      onProgress?.(Math.max(15, pct));
    });
  } catch (directErr) {
    console.warn('Direct ImageKit upload failed, falling back to API proxy:', directErr);
  }

  // Fallback path: server proxy route (still benefits from compressed file!)
  const proxyForm = new FormData();
  proxyForm.append('file', processedFile);
  proxyForm.append('folder', folder);
  proxyForm.append('fileName', finalName);

  const res = await fetch('/api/imagekit/upload', {
    method: 'POST',
    body: proxyForm,
  });

  if (!res.ok) {
    const error = await res.json().catch(() => ({ error: 'Upload failed' }));
    throw new Error(error.error || error.message || 'Upload failed');
  }

  onProgress?.(100);
  return res.json();
}

export async function deleteFromImageKit(fileId: string): Promise<void> {
  const res = await fetch('/api/imagekit/delete', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileId }),
  });

  if (!res.ok) {
    const error = await res.json().catch(() => ({ message: 'Delete failed' }));
    throw new Error(error.message || 'Delete failed');
  }
}
