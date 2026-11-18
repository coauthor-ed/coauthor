/**
 * Read a pairing QR with the device camera (Q-104 step 3).
 *
 * Only where the browser allows the camera: a secure context (https or
 * localhost). On the plain-http LAN address the phone's own camera app
 * reads the QR instead (it holds a link that opens this app with the code
 * filled in), or the parent types the code.
 *
 * BarcodeDetector where it exists (Chrome Android); otherwise the vendored
 * jsQR decoder (Firefox, iOS Safari), imported only when scanning starts.
 */
import { appUrl } from '../basePath.js';

export function canScan() {
  return !!(globalThis.isSecureContext && globalThis.navigator?.mediaDevices?.getUserMedia);
}

async function makeDetector() {
  try {
    if ('BarcodeDetector' in globalThis) {
      const formats = await globalThis.BarcodeDetector.getSupportedFormats?.();
      if (!formats || formats.includes('qr_code')) {
        const det = new globalThis.BarcodeDetector({ formats: ['qr_code'] });
        return async (video) => (await det.detect(video))[0]?.rawValue || null;
      }
    }
  } catch { /* fall back to jsQR */ }
  const { default: jsQR } = await import(appUrl('vendor/jsqr.js'));
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  return async (video) => {
    const w = video.videoWidth, h = video.videoHeight;
    if (!w || !h) return null;
    const scale = Math.min(1, 640 / Math.max(w, h));
    canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })?.data || null;
  };
}

/**
 * Start the camera into `video` and call onText(text) once a QR is read.
 * Returns { stop() }. Throws with a parent-readable message if the camera
 * cannot start.
 */
export async function startScan(video, onText) {
  if (!canScan()) throw new Error('This browser cannot use the camera here. Type the code instead.');
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
  } catch {
    throw new Error('The camera did not start. Allow the camera, or type the code instead.');
  }
  video.srcObject = stream;
  video.setAttribute('playsinline', '');
  video.muted = true;
  await video.play().catch(() => {});
  const detect = await makeDetector();
  let stopped = false;
  const stop = () => {
    stopped = true;
    stream.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
  };
  (async function loop() {
    while (!stopped) {
      // eslint-disable-next-line no-await-in-loop
      const text = await detect(video).catch(() => null);
      if (stopped) return;
      if (text) { stop(); onText(text); return; }
      // eslint-disable-next-line no-await-in-loop
      await new Promise((r) => setTimeout(r, 250));
    }
  }());
  return { stop };
}
