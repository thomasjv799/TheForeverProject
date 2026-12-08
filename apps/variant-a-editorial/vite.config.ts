import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@mock': path.resolve(__dirname, '../../shared/mock') } },
  server: { fs: { allow: [path.resolve(__dirname, '../..')] } },
  build: { chunkSizeWarningLimit: 1500 },
});
