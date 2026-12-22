// Copies the picture decoders that pdf.js loads on demand. Old scans are often JBIG2 or JPEG 2000.
import { cpSync, mkdirSync } from 'node:fs';

mkdirSync('public/pdf', { recursive: true });
for (const f of ['jbig2.wasm', 'jbig2_nowasm_fallback.js', 'openjpeg.wasm', 'openjpeg_nowasm_fallback.js', 'qcms_bg.wasm']) {
  cpSync(`node_modules/pdfjs-dist/wasm/${f}`, `public/pdf/${f}`);
}
