// Copies files the browser loads from our own site (never a CDN) into public/vendor before the build.
// The barcode reader's WebAssembly is fetched only when a member taps "Scan a barcode" (C24).
import { mkdirSync, copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const dist = dirname(require.resolve('zxing-wasm/reader'));
const wasm = join(dist, '..', '..', 'reader', 'zxing_reader.wasm');
mkdirSync(new URL('../public/vendor/', import.meta.url), { recursive: true });
copyFileSync(wasm, new URL('../public/vendor/zxing_reader.wasm', import.meta.url));
console.log('Copied the barcode reader to public/vendor/.');
