import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/ar',
    name: 'GIVORA — جيفورا',
    short_name: 'GIVORA',
    description:
      'تطبيق جيفورا الرسمي — أجدد المنتجات التريندي وبوكسات الهدايا وتوصيل سريع لكل محافظات مصر.',
    start_url: '/ar?source=pwa',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    lang: 'ar',
    dir: 'rtl',
    background_color: '#09090B',
    theme_color: '#09090B',
    categories: ['shopping', 'lifestyle'],
    icons: [
      {
        src: '/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
    shortcuts: [
      {
        name: 'تتبع طلبك',
        short_name: 'التتبع',
        url: '/ar/track-order',
        icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'سلة المشتريات',
        short_name: 'السلة',
        url: '/ar/cart',
        icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
      },
    ],
  };
}
