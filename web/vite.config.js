import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  preview: { headers: { 'Content-Security-Policy': "base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; upgrade-insecure-requests" } },
  build: {
    rollupOptions: {
      input: {
        legacy: fileURLToPath(new URL('./index.html', import.meta.url)),
        studio: fileURLToPath(new URL('./studio.html', import.meta.url)),
        oauth: fileURLToPath(new URL('./oauth-google.html', import.meta.url)),
        androidReturn: fileURLToPath(new URL('./android-oauth-return.html', import.meta.url)),
        privacy: fileURLToPath(new URL('./privacidade.html', import.meta.url)),
      },
    },
  },
  optimizeDeps: { include: ['@diffusionstudio/piper-wasm/build/piper_phonemize.js'], exclude: ['onnxruntime-web/wasm'] },
});
