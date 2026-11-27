/** OpenCV.js (wasm) in a browser, a worker or node. Resolves once the runtime is ready. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Cv = any;
let cached: Promise<Cv> | null = null;

// returned inside a holder: the runtime is thenable, and an async function would try to resolve it
async function raw(): Promise<{ cv: any }> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const inNode = typeof process !== 'undefined' && !!process.versions?.node && typeof document === 'undefined' && typeof (globalThis as { WorkerGlobalScope?: unknown }).WorkerGlobalScope === 'undefined';
  if (inNode) {
    // the package exports a bare Promise, which an ES `import` cannot take under node: use require
    const { createRequire } = await import(/* @vite-ignore */ 'node:module');
    return { cv: createRequire(import.meta.url)('@techstark/opencv-js') };
  }
  // browser or worker: the package is a UMD bundle that exports a thenable. A bundler's import interop mangles that, so
  // fetch the file and evaluate it ourselves with an explicit `module`.
  // served as a plain static file (copied from the package by `npm run vendor`), so no bundler or dev transform touches it
  const code = await (await fetch(`${import.meta.env.BASE_URL}vendor/opencv.js`)).text();
  const mod: { exports: unknown } = { exports: {} };
  new Function('module', 'exports', 'require', `${code}\n//# sourceURL=opencv.js`)(mod, mod.exports, () => { throw new Error('opencv.js asked for require()'); });
  return { cv: mod.exports };
}

export function loadCv(): Promise<Cv> {
  if (!cached) {
    cached = (async () => {
      let cv = (await raw()).cv;
      // the runtime object is itself thenable: wrap it, or resolving a promise with it would call its `then` again
      if (typeof cv?.then === 'function') cv = (await new Promise<{ x: unknown }>((resolve) => { cv.then((x: unknown) => resolve({ x })); })).x;
      if (!cv.Mat) await new Promise<void>((r) => { cv.onRuntimeInitialized = () => r(); });
      return cv;
    })();
  }
  return cached;
}
