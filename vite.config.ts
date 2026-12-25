import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: '/blockslice/',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'icons/apple-touch-icon.png',
        'icons/icon-192.png',
        'icons/icon-512.png',
        'icons/icon-maskable-512.png',
      ],
      manifest: {
        name: 'BlockSlice — Construções Minecraft',
        short_name: 'BlockSlice',
        description:
          'Visualize construções do Minecraft em 3D e planta 2D camada por camada com lista de materiais em packs.',
        start_url: '/blockslice/',
        scope: '/blockslice/',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#0B0E14',
        background_color: '#0B0E14',
        lang: 'pt-BR',
        icons: [
          {
            src: 'icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
        globIgnores: ['builds/**'],
        runtimeCaching: [
          {
            urlPattern: /\/builds\/.*\.json(\?.*)?$/,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'builds-json',
              networkTimeoutSeconds: 3,
              expiration: {
                maxEntries: 80,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: /\/builds\/images\/.*\.(webp|png|jpe?g)(\?.*)?$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'builds-images',
              expiration: {
                maxEntries: 120,
                maxAgeSeconds: 60 * 60 * 24 * 90,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
});
