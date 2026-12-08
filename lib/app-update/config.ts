export interface AppUpdateConfig {
  enabled: boolean;
  storeLatestBuild: number;
  storeVersionName: string;
  adminLatestBuild: number;
  adminVersionName: string;
  titleAr: string;
  titleEn: string;
  notesAr: string;
  notesEn: string;
  forceUpdate: boolean;
  storeDownloadUrl: string;
  adminDownloadUrl: string;
  updatedAt?: string;
}

export const DEFAULT_APP_UPDATE_CONFIG: AppUpdateConfig = {
  enabled: false,
  storeLatestBuild: 7,
  storeVersionName: '1.0.7',
  adminLatestBuild: 7,
  adminVersionName: '1.0.7',
  titleAr: 'تحديث جديد متاح لتطبيق GIVORA',
  titleEn: 'New GIVORA App Update Available',
  notesAr:
    '• تحسين سرعة التصفح وفتح الصفحات\n• تصميم مطوّر وأكثر سلاسة لتجربة تسوق أسرع\n• تحسينات في استقرار الإشعارات والطلبات',
  notesEn:
    '• Faster browsing & smoother navigation\n• Refined luxury storefront experience\n• Improved notification reliability',
  forceUpdate: false,
  storeDownloadUrl: 'https://github.com/meda117/Givoraegy/releases/latest/download/GIVORA.apk',
  adminDownloadUrl: 'https://github.com/meda117/Givoraegy/releases/latest/download/GIVORA-Admin.apk',
};

export function mergeAppUpdateConfig(raw: any): AppUpdateConfig {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_APP_UPDATE_CONFIG };
  return {
    enabled: Boolean(raw.enabled),
    storeLatestBuild: Math.max(1, Number(raw.storeLatestBuild) || DEFAULT_APP_UPDATE_CONFIG.storeLatestBuild),
    storeVersionName: String(raw.storeVersionName || DEFAULT_APP_UPDATE_CONFIG.storeVersionName).trim(),
    adminLatestBuild: Math.max(1, Number(raw.adminLatestBuild) || DEFAULT_APP_UPDATE_CONFIG.adminLatestBuild),
    adminVersionName: String(raw.adminVersionName || DEFAULT_APP_UPDATE_CONFIG.adminVersionName).trim(),
    titleAr: String(raw.titleAr || DEFAULT_APP_UPDATE_CONFIG.titleAr).trim(),
    titleEn: String(raw.titleEn || DEFAULT_APP_UPDATE_CONFIG.titleEn).trim(),
    notesAr: String(raw.notesAr ?? DEFAULT_APP_UPDATE_CONFIG.notesAr),
    notesEn: String(raw.notesEn ?? DEFAULT_APP_UPDATE_CONFIG.notesEn),
    forceUpdate: Boolean(raw.forceUpdate),
    storeDownloadUrl: String(raw.storeDownloadUrl || DEFAULT_APP_UPDATE_CONFIG.storeDownloadUrl).trim(),
    adminDownloadUrl: String(raw.adminDownloadUrl || DEFAULT_APP_UPDATE_CONFIG.adminDownloadUrl).trim(),
    updatedAt: String(raw.updatedAt || ''),
  };
}
