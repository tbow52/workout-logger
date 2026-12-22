import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * Two builds from one code base.
 *
 * `npm run build` makes a site you host yourself. It keeps the tree in the browser, and can read
 * printed text offline with Tesseract.
 * `npm run build:page` makes the files for a private Claude artifact, where the page's own database,
 * file storage and Claude take over those jobs. File names stay the same from build to build there,
 * so a new version replaces the old files.
 */
export default defineConfig(({ mode }) => {
  const page = mode === 'page';
  return {
    base: './',
    plugins: [react(), ...(page ? [] : [offlineOcr()])],
    define: { __PAGE__: JSON.stringify(page) },
    worker: {
      format: 'es' as const,
      rolldownOptions: page ? { output: { entryFileNames: 'app/[name].js', chunkFileNames: 'app/[name].js', assetFileNames: 'app/[name][extname]' } } : {},
    },
    build: {
      outDir: page ? 'dist-page' : 'dist',
      target: 'es2022',
      minify: !page,
      cssMinify: !page,
      assetsInlineLimit: 0,
      modulePreload: { polyfill: false },
      chunkSizeWarningLimit: 1500,
      rolldownOptions: page
        ? { output: { entryFileNames: 'app/[name].js', chunkFileNames: 'app/[name].js', assetFileNames: 'app/[name][extname]' } }
        : {},
    },
    test: { environment: 'node', include: ['tests/unit/**/*.test.ts'] },
  };
});

/** Copies the text recognition engine and its English and German models next to the site. */
function offlineOcr(): Plugin {
  const from = (p: string) => resolve(import.meta.dirname, 'node_modules', p);
  return {
    name: 'offline-ocr',
    apply: 'build',
    closeBundle() {
      const out = resolve(import.meta.dirname, 'dist/ocr');
      mkdirSync(out, { recursive: true });
      const files: [string, string][] = [
        ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
        ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
        ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
        ['tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'],
        ['@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'eng.traineddata.gz'],
        ['@tesseract.js-data/deu/4.0.0_best_int/deu.traineddata.gz', 'deu.traineddata.gz'],
      ];
      for (const [src, name] of files) if (existsSync(from(src))) cpSync(from(src), resolve(out, name));
    },
  };
}
