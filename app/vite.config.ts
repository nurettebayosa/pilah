import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Cross-origin isolation lets onnxruntime-web run the detector on several CPU cores (SharedArrayBuffer).
// Everything the app loads is same-origin, so require-corp costs nothing. vercel.json sets the same headers.
const isolation = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' }

// https://vite.dev/config/
export default defineConfig({
  server: { headers: isolation },
  preview: { headers: isolation },
  plugins: [
    react(),
    // Offline-first: the app shell is precached on first visit, so a unit keeps recording with no signal.
    // The 30 MB detector runtime and the model are cached the first time Scan is opened, not up front,
    // so a cheap phone on a data plan only pays for them if the unit actually uses the camera.
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Pilah: buku bank sampah',
        short_name: 'Pilah',
        description: 'Buku tabungan, nota bertanda tangan dan laporan 6 bulanan untuk bank sampah. Jalan tanpa internet.',
        lang: 'id',
        start_url: '/#/setor',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#fcfcfa',
        theme_color: '#fcfcfa',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        globIgnores: ['**/ort*.js'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => /\/assets\/ort.*\.(wasm|js|mjs)$/.test(url.pathname) || url.pathname.startsWith('/models/'),
            handler: 'CacheFirst',
            options: { cacheName: 'pilah-detector', expiration: { maxEntries: 12 }, cacheableResponse: { statuses: [200] } },
          },
        ],
      },
    }),
  ],
})
