import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Team Nova — Climate-Smart Farming',
        short_name: 'Nova',
        start_url: '/',
        display: 'standalone',
        theme_color: '#166534',
        background_color: '#ffffff',
        // TODO(Day 3): add icon-192.png / icon-512.png
        icons: [],
      },
    }),
  ],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:8000', changeOrigin: true },
    },
  },
});
