import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Givora | جيفورا',
    short_name: 'GIVORA',
    description:
      'جيفورا (Givora) متجر مصري عصري يضم تشكيلة واسعة ومتجددة من أجدد المنتجات التريندي والمميزة وبوكسات الهدايا.',
    start_url: '/ar',
    display: 'standalone',
    background_color: '#09090B',
    theme_color: '#09090B',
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
        purpose: 'maskable',
      },
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
