import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../..');

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@mock': path.resolve(__dirname, '../../shared/mock') } },
  server: { fs: { allow: [repoRoot] } },
  build: {
    chunkSizeWarningLimit: 1200,
  },
});
