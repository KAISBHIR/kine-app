/**
 * HTTP security and caching headers, shared by the deploy build
 * (server/build.mjs) and the local production preview (vite preview).
 *
 * Content-Security-Policy, in plain words: the app runs only its own code,
 * loads fonts, models and the pose engine only from its own origin, talks
 * only to its own API and to the private video store, cannot be framed by
 * another site, and the camera is the only device it may ask for.
 */
export const CSP = [
  "default-src 'self'",
  // The pose engine is WebAssembly: compiling it needs 'wasm-unsafe-eval' (not 'unsafe-eval').
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  // Inline style attributes carry layout values (progress bars, chart bars).
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  // Small font subsets are inlined by the build as data: URLs (our own files).
  "font-src 'self' data:",
  // Consented videos: the browser uploads to Vercel Blob and the physio plays a signed link.
  "media-src 'self' blob: https://*.blob.vercel-storage.com",
  "connect-src 'self' https://vercel.com https://*.blob.vercel-storage.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export const SECURITY_HEADERS = {
  'Content-Security-Policy': CSP,
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

/** Long cache for files that never change under the same name. */
export const CACHE_ROUTES = [
  { src: '^/assets/(.*)$', headers: { 'Cache-Control': 'public, max-age=31536000, immutable' }, continue: true },
  {
    src: '^/(models|mediapipe|voice)/(.*)$',
    headers: { 'Cache-Control': 'public, max-age=604800, stale-while-revalidate=86400' },
    continue: true,
  },
  // The service worker must always be checked for updates.
  { src: '^/sw\\.js$', headers: { 'Cache-Control': 'no-cache' }, continue: true },
];
