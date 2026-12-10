import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as { version: string };

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // Versioned filename bypasses an old Cloudflare-cached /sw.js.
      filename: `sw-${pkg.version}.js`,
      includeAssets: ['favicon.svg', 'favicon.ico', 'nada-n-serif.ico', 'icons/*.png'],
      manifest: {
        id: '/',
        name: 'Nada',
        short_name: 'Nada',
        description: 'Music player untuk library pribadi',
        lang: 'id',
        theme_color: '#050507',
        background_color: '#050507',
        display: 'standalone',
        display_override: ['standalone', 'minimal-ui'],
        prefer_related_applications: false,
        orientation: 'any',
        start_url: '/',
        scope: '/',
        icons: [
          { src: '/icons/nada-serif-192.png?v=0.1.24', sizes: '192x192', type: 'image/png' },
          { src: '/icons/nada-serif-512.png?v=0.1.24', sizes: '512x512', type: 'image/png' },
          {
            src: '/icons/nada-serif-maskable-512.png?v=0.1.24',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        shortcuts: [
          { name: 'Car Mode', short_name: 'Car', url: '/car' },
          { name: 'Liked Songs', short_name: 'Liked', url: '/liked' },
          { name: 'Search', short_name: 'Search', url: '/search' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
        runtimeCaching: [
          {
            urlPattern: /\/api\/covers\/.*/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'nada-covers',
              expiration: { maxEntries: 1500, maxAgeSeconds: 60 * 60 * 24 * 30 },
            },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:8300',
    },
  },
  build: {
    outDir: 'dist/web',
    target: 'chrome90',
    sourcemap: false,
  },
});
