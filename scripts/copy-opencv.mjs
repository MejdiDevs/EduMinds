/** Copies OpenCV.js from the package to public/vendor so it is served as a plain static file (dev and build). */
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const from = join(root, 'node_modules/@techstark/opencv-js/dist/opencv.js');
const to = join(root, 'public/vendor/opencv.js');
mkdirSync(dirname(to), { recursive: true });
if (!existsSync(to) || statSync(to).size !== statSync(from).size) { copyFileSync(from, to); console.log('vendor/opencv.js updated'); }

// hand tracking (the workbench's pinch): MediaPipe's wasm runtime next to the model that is already in public/vendor
const mpFrom = join(root, 'node_modules/@mediapipe/tasks-vision/wasm'), mpTo = join(root, 'public/vendor/mediapipe');
mkdirSync(mpTo, { recursive: true });
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm', 'vision_wasm_nosimd_internal.js', 'vision_wasm_nosimd_internal.wasm']) {
  const a = join(mpFrom, f), b = join(mpTo, f);
  if (existsSync(a) && (!existsSync(b) || statSync(a).size !== statSync(b).size)) { copyFileSync(a, b); console.log('vendor/mediapipe/' + f + ' updated'); }
}
