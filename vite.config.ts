import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    return {
      server: {
        port: 3000,
        host: '0.0.0.0',
        allowedHosts: true,
        hmr: false,
        ws: false,
      },
      plugins: [
        react(),
        tailwindcss(),
        VitePWA({
          registerType: 'autoUpdate',
          includeAssets: ['icon.svg', 'app-logo.svg', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'sw-push.js'],
          workbox: {
            maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
            globPatterns: ['**/*.{js,css,svg,png,ico,json}'],
            globIgnores: ['**/sw-push.js', '**/index.html'],
            importScripts: ['/sw-push.js'],
            cleanupOutdatedCaches: true,
            clientsClaim: true,
            skipWaiting: true,
            navigateFallback: null,
            navigateFallbackDenylist: [/^\/api\//, /\.xlsx$/],
            runtimeCaching: [
              {
                urlPattern: ({ request }) => request.mode === 'navigate',
                handler: 'NetworkFirst',
                options: {
                  cacheName: 'pages-network-first',
                  networkTimeoutSeconds: 3,
                  expiration: {
                    maxEntries: 10,
                    maxAgeSeconds: 24 * 60 * 60,
                  },
                },
              },
            ],
          },
          manifest: {
            id: '/',
            name: 'Clay Performance',
            short_name: 'ClayPerf',
            description: 'Professional Clay Shooting Performance Tracker',
            theme_color: '#0f172a',
            background_color: '#ea580c',
            display: 'standalone',
            start_url: '/',
            scope: '/',
            icons: [
              {
                src: '/apple-touch-icon.png',
                sizes: '180x180',
                type: 'image/png',
                purpose: 'any'
              },
              {
                src: '/icon-192.png',
                sizes: '192x192',
                type: 'image/png',
                purpose: 'any'
              },
              {
                src: '/icon-512.png',
                sizes: '512x512',
                type: 'image/png',
                purpose: 'any'
              },
              {
                src: '/icon-512.png',
                sizes: '512x512',
                type: 'image/png',
                purpose: 'maskable'
              },
              {
                src: '/icon.svg',
                sizes: 'any',
                type: 'image/svg+xml',
                purpose: 'any'
              }
            ]
          }
        })
      ],
      define: {
        'process.env.GEMINI_API_KEY': JSON.stringify(process.env.GEMINI_API_KEY || env.GEMINI_API_KEY || '')
      },
      build: {
        outDir: 'dist',
        emptyOutDir: true,
        chunkSizeWarningLimit: 1000,
        reportCompressedSize: false,
        rollupOptions: {
          output: {
            manualChunks: {
              'vendor-react': ['react', 'react-dom'],
              'vendor-motion': ['motion'],
              'vendor-charts': ['recharts'],
              'vendor-maps': ['leaflet', 'react-leaflet', 'leaflet-gesture-handling'],
              'vendor-export': ['xlsx', 'jspdf', 'jspdf-autotable', 'html2canvas'],
              'vendor-icons': ['lucide-react']
            }
          }
        }
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        },
        dedupe: ['react', 'react-dom']
      }
    };
});
