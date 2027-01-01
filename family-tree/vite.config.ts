import { copyFileSync, createReadStream, mkdirSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * Three builds from one code base.
 *
 * `npm run build` makes a site you host yourself. It keeps the tree in the browser, and can read
 * printed text offline with Tesseract.
 * `npm run build:page` makes the files for a private Claude artifact, where the page's own database,
 * file storage and Claude take over those jobs. File names stay the same from build to build there,
 * so a new version replaces the old files.
 * `npm run build:view` makes a site that only shows a tree, read from `tree/` next to it.
 */
export default defineConfig(({ mode }) => {
  const page = mode === 'page', view = mode === 'view';
  return {
    base: './',
    plugins: [react(), ...(page || view ? [] : [offlineOcr()]), ...(view ? [keepPrivate()] : [])],
    define: { __PAGE__: JSON.stringify(page || view), __VIEW__: JSON.stringify(view) },
    worker: {
      format: 'es' as const,
      rolldownOptions: page ? { output: { entryFileNames: 'app/[name].js', chunkFileNames: 'app/[name].js', assetFileNames: 'app/[name][extname]' } } : {},
    },
    build: {
      outDir: page ? 'dist-page' : view ? 'dist-view' : 'dist',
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

/** Asks search engines and shared caches to leave the site alone, on hosts that read a _headers file. */
const keepPrivate = (): Plugin => ({
  name: 'keep-private',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: '_headers', source: [
      '/*', '  X-Robots-Tag: noindex, nofollow', '  Referrer-Policy: no-referrer', '  X-Content-Type-Options: nosniff', "  Content-Security-Policy: frame-ancestors 'none'",
      '/tree/*', '  Cache-Control: private, no-cache', '',
    ].join('\n') });
  },
});

/** Puts the text recognition engine and its English and German models next to the site, under ocr/. */
function offlineOcr(): Plugin {
  const files = [
    'tesseract.js/dist/worker.min.js',
    'tesseract.js-core/tesseract-core-lstm.wasm.js',
    'tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
    'tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js',
    '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
    '@tesseract.js-data/deu/4.0.0_best_int/deu.traineddata.gz',
  ].map((p) => ({ name: basename(p), path: resolve(import.meta.dirname, 'node_modules', p) }));
  let out = '';
  return {
    name: 'offline-ocr',
    configResolved(config) {
      out = resolve(config.root, config.build.outDir, 'ocr');
    },
    configureServer(server) {
      server.middlewares.use('/ocr', (req, res, next) => {
        const file = files.find((f) => `/${f.name}` === req.url?.split('?')[0]);
        if (!file) return next();
        res.setHeader('content-type', file.name.endsWith('.js') ? 'text/javascript' : 'application/gzip');
        createReadStream(file.path).pipe(res);
      });
    },
    writeBundle() {
      mkdirSync(out, { recursive: true });
      for (const f of files) copyFileSync(f.path, resolve(out, f.name));
    },
  };
}
