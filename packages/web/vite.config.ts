import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { createReadStream, existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const require = createRequire(import.meta.url);
const packageDir = (name: string, from: NodeRequire = require): string => dirname(from.resolve(`${name}/package.json`));

/**
 * The files pdf.js and Tesseract fetch while they run. Both libraries default
 * to a public CDN; the browser edition serves them itself, so opening a
 * document never tells another site about it.
 */
function vendorFiles(): Plugin {
  const pdfjs = packageDir('pdfjs-dist');
  const tesseract = packageDir('tesseract.js');
  const core = packageDir('tesseract.js-core', createRequire(join(tesseract, 'package.json')));
  const lang = packageDir('@tesseract.js-data/eng');

  const files = new Map<string, string>([
    ['vendor/ocr/worker.min.js', join(tesseract, 'dist/worker.min.js')],
    ['vendor/ocr/lang/eng.traineddata.gz', join(lang, '4.0.0_best_int/eng.traineddata.gz')],
  ]);
  const addAll = (dir: string, to: string, keep: RegExp): void => {
    for (const f of readdirSync(dir)) if (keep.test(f)) files.set(`${to}/${f}`, join(dir, f));
  };
  // One of these three is fetched, whichever the visitor's processor supports.
  addAll(core, 'vendor/ocr/core', /-lstm\.wasm\.js$/);
  addAll(join(pdfjs, 'standard_fonts'), 'vendor/pdfjs/standard_fonts', /./);
  addAll(join(pdfjs, 'wasm'), 'vendor/pdfjs/wasm', /^(?!quickjs)/);

  return {
    name: 'vendor-files',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = files.get((req.url ?? '').split('?')[0]!.slice(1));
        if (!path || !existsSync(path)) return next();
        if (/\.m?js$/.test(path)) res.setHeader('content-type', 'text/javascript');
        if (path.endsWith('.wasm')) res.setHeader('content-type', 'application/wasm');
        createReadStream(path).pipe(res);
      });
    },
    generateBundle() {
      for (const [fileName, path] of files) {
        this.emitFile({ type: 'asset', fileName, source: readFileSync(path), originalFileName: basename(path) });
      }
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), ...(mode === 'demo' ? [vendorFiles()] : [])],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  worker: { format: 'es' as const },
  server: {
    port: 5173,
    // The API is a separate process; proxying keeps the session cookie first-party.
    proxy: { '/api': { target: process.env['FC_API_URL'] ?? 'http://localhost:3000', changeOrigin: false } },
  },
  build: { outDir: 'dist', sourcemap: true },
}));
