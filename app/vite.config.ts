import react from '@vitejs/plugin-react'
import { createReadStream, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Cross-origin isolation lets onnxruntime-web run the detector on several CPU cores (SharedArrayBuffer).
// Everything the app loads is same-origin, so require-corp costs nothing. vercel.json sets the same headers.
const isolation = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' }

/**
 * onnxruntime-web starts its worker threads from its own .mjs file. If Vite bundles that file, the worker gets
 * Vite's page helpers and dies on `document`. So the runtime is served as-is from /ort/ (dev and build alike)
 * and the detector points `env.wasm.wasmPaths` there.
 */
function ortRuntime(): Plugin {
  const dir = resolve('node_modules/onnxruntime-web/dist')
  const files = ['ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm']
  const type = (f: string) => (f.endsWith('.wasm') ? 'application/wasm' : 'text/javascript')
  return {
    name: 'pilah-ort-runtime',
    configureServer(server) {
      server.middlewares.use('/ort/', (req, res, next) => {
        const f = (req.url ?? '').slice(1).split('?')[0]
        if (!files.includes(f)) return next()
        res.setHeader('Content-Type', type(f))
        for (const [k, v] of Object.entries(isolation)) res.setHeader(k, v)
        createReadStream(resolve(dir, f)).pipe(res)
      })
    },
    generateBundle() {
      for (const f of files) this.emitFile({ type: 'asset', fileName: `ort/${f}`, source: readFileSync(resolve(dir, f)) })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  server: { headers: isolation },
  preview: { headers: isolation },
  plugins: [
    react(),
    ortRuntime(),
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
        globIgnores: ['**/ort*.js', 'ort/**'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        runtimeCaching: [
          {
            // The model card is small and says which model build is current, so it is fetched fresh when online.
            urlPattern: ({ url }) => url.pathname.startsWith('/models/') && url.pathname.endsWith('.json'),
            handler: 'NetworkFirst',
            options: { cacheName: 'pilah-model-card', networkTimeoutSeconds: 3 },
          },
          {
            // The runtime and the model never change under the same URL (the model is loaded as ?v=<hash>), so the
            // cached copy is always right and a new build simply arrives under a new key.
            urlPattern: ({ url }) => (/\/assets\/ort.*\.(wasm|js|mjs)$/.test(url.pathname) || url.pathname.startsWith('/ort/')) || (url.pathname.startsWith('/models/') && url.pathname.endsWith('.onnx')),
            handler: 'CacheFirst',
            options: { cacheName: 'pilah-detector', expiration: { maxEntries: 12 }, cacheableResponse: { statuses: [200] } },
          },
        ],
      },
    }),
  ],
})
