import {defineConfig} from 'vite';
import {fileURLToPath} from 'node:url';
export default defineConfig({base:'/avc-render/',publicDir:false,build:{outDir:'device-dist',emptyOutDir:true,rollupOptions:{input:fileURLToPath(new URL('./device.html',import.meta.url))}},optimizeDeps:{include:['@diffusionstudio/piper-wasm/build/piper_phonemize.js'],exclude:['onnxruntime-web/wasm']}});
