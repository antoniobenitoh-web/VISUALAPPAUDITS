import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import fs from 'fs'
import path from 'path'

const APP_VERSION = '1.4.11'

export default defineConfig({
  base: './', // Permite despliegue estático en GitHub Pages, Vercel o Netlify
  define: {
    __BUILD_TIME__: JSON.stringify(new Date().toLocaleString('es-ES', { 
      day: '2-digit', 
      month: '2-digit', 
      year: 'numeric', 
      hour: '2-digit', 
      minute: '2-digit'
    })),
    __APP_VERSION__: JSON.stringify(APP_VERSION)
  },
  plugins: [
    {
      name: 'generate-version-json',
      closeBundle() {
        const outDir = path.resolve(__dirname, 'dist')
        if (fs.existsSync(outDir)) {
          fs.writeFileSync(
            path.join(outDir, 'version.json'),
            JSON.stringify({ version: APP_VERSION })
          )
        }
      }
    },
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'images/app-icon-1024.png', 'images/xiaomi_logo.png', 'images/salesland_logo.png'],
      manifest: {
        name: 'Brand Spaces Retail Audit PWA',
        short_name: 'BrandAudit',
        description: 'PWA de auditoría de espacios y planogramas de retail para promotores y GPVs',
        theme_color: '#072431',
        background_color: '#072431',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      },
      workbox: {
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,ico,svg}'],
        runtimeCaching: [
          {
            urlPattern: /\/images\/.*\.(?:png|jpg|jpeg|webp|svg)$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'planogram-images-cache',
              expiration: {
                maxEntries: 120,
                maxAgeSeconds: 60 * 60 * 24 * 30
              }
            }
          }
        ]
      }
    })
  ]
})
