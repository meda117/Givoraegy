import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./i18n.ts');

const nextConfig: NextConfig = {
  reactStrictMode: false,
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'ik.imagekit.io',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: '*.googleusercontent.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'lh4.googleusercontent.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'lh5.googleusercontent.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'lh6.googleusercontent.com',
        pathname: '/**',
      },
    ],
  },
  serverExternalPackages: ['firebase-admin', 'web-push'],
  devIndicators: false,
  async headers() {
    const publicSwrHeaders = [
      {
        key: 'Cache-Control',
        value: 'public, max-age=0, s-maxage=30, stale-while-revalidate=120',
      },
    ];
    const privateNoCacheHeaders = [
      {
        key: 'Cache-Control',
        value: 'private, no-cache, must-revalidate',
      },
    ];
    const noStoreHeaders = [
      {
        key: 'Cache-Control',
        value: 'no-store, max-age=0',
      },
    ];
    return [
      // Default storefront pages: allow bfcache & fast revalidation without stale caching
      { source: '/:locale(ar|en)/:path*', headers: privateNoCacheHeaders },
      // Public catalog & home routes: ultra-fast 30s Vercel Edge CDN + SWR (instant load in Egypt & Android APK!)
      { source: '/:locale(ar|en)', headers: publicSwrHeaders },
      { source: '/:locale(ar|en)/products/:path*', headers: publicSwrHeaders },
      { source: '/:locale(ar|en)/trending-gifts', headers: publicSwrHeaders },
      { source: '/:locale(ar|en)/gift-boxes', headers: publicSwrHeaders },
      // Sensitive / dynamic routes: strictly no-store
      { source: '/:locale(ar|en)/admin', headers: noStoreHeaders },
      { source: '/:locale(ar|en)/admin/:path*', headers: noStoreHeaders },
      { source: '/:locale(ar|en)/auth/:path*', headers: noStoreHeaders },
      { source: '/api/:path*', headers: noStoreHeaders },
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
