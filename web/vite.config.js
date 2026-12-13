import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  preview: { headers: { 'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'self' https://137-131-243-114.sslip.io https://huggingface.co https://*.huggingface.co https://*.hf.co https://pt.wikipedia.org blob: data:; img-src 'self' data: blob:; media-src 'self' blob:; worker-src 'self' blob:; font-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'" } },
  build: {
    rollupOptions: {
      input: {
        legacy: fileURLToPath(new URL('./index.html', import.meta.url)),
        studio: fileURLToPath(new URL('./studio.html', import.meta.url)),
      },
    },
  },
  optimizeDeps: { exclude: ['onnxruntime-web/wasm'] },
});
