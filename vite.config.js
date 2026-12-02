import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // base tương đối: hoạt động cả ở local lẫn GitHub Pages (subpath /tubekey-clone/)
  base: './',
  server: { port: 5173, host: true },
  build: { outDir: 'dist', sourcemap: false }
});
