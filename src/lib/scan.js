// Scan a book's barcode with the phone or laptop camera (launch list C24).
// Uses the browser's own BarcodeDetector where there is one (Chrome on Android), otherwise the
// zxing reader, whose WebAssembly is served from our own site (public/vendor) and only loaded
// when a member taps "Scan a barcode". Nothing leaves the device: frames are read in the page.
import { isValidIsbn } from './rules.js';

const wasmUrl = () => new URL(`${document.documentElement.dataset.root || '/'}vendor/zxing_reader.wasm`, location.href).href;

async function nativeReader() {
  if (!('BarcodeDetector' in window)) return null;
  try {
    const formats = await window.BarcodeDetector.getSupportedFormats();
    if (!formats.includes('ean_13')) return null;
    const d = new window.BarcodeDetector({ formats: ['ean_13'] });
    return async (video) => (await d.detect(video)).map((b) => b.rawValue);
  } catch { return null; }
}

async function zxingReader() {
  const { prepareZXingModule, readBarcodes } = await import('zxing-wasm/reader');
  prepareZXingModule({ overrides: { locateFile: (path, prefix) => (path.endsWith('.wasm') ? wasmUrl() : prefix + path) } });
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  return async (video) => {
    if (!video.videoWidth) return [];
    canvas.width = video.videoWidth; canvas.height = video.videoHeight;
    ctx.drawImage(video, 0, 0);
    const found = await readBarcodes(ctx.getImageData(0, 0, canvas.width, canvas.height), { formats: ['EAN13'], tryHarder: true, maxNumberOfSymbols: 1 });
    return found.filter((b) => b.isValid).map((b) => b.text);
  };
}

/** Only book barcodes: an ISBN-13 (978/979) with a good check digit. */
export const bookCode = (text) => {
  const s = String(text || '').replace(/\D/g, '');
  return /^97[89]\d{10}$/.test(s) && isValidIsbn(s) ? s : null;
};

export const canScan = () => !!navigator.mediaDevices?.getUserMedia;

/**
 * Start the camera in `video` and call onIsbn(isbn) for each new book barcode it sees.
 * Returns stop(). Throws 'no_camera' when the camera can't be opened (no camera, or permission refused).
 */
export async function startScanner(video, onIsbn) {
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
  } catch { throw new Error('no_camera'); }
  video.srcObject = stream;
  video.setAttribute('playsinline', '');
  video.muted = true;
  await video.play().catch(() => {});
  const read = (await nativeReader()) || (await zxingReader());
  let live = true;
  let last = '';
  let lastAt = 0;
  const tick = async () => {
    if (!live) return;
    try {
      for (const raw of await read(video)) {
        const isbn = bookCode(raw);
        // The same book held in view counts once; scanning it again after 3 seconds counts again.
        if (isbn && (isbn !== last || Date.now() - lastAt > 3000)) { last = isbn; lastAt = Date.now(); onIsbn(isbn); }
      }
    } catch { /* a frame that couldn't be read */ }
    if (live) setTimeout(tick, 250);
  };
  tick();
  return () => { live = false; for (const t of stream.getTracks()) t.stop(); video.srcObject = null; };
}
