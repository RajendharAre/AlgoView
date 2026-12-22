// Only allow the app's own origins. Requests proxied through Firebase
// Hosting rewrites (same-origin) never need CORS headers at all.
export const ALLOWED_ORIGINS = [
  'https://algovieww.me',
  'https://www.algovieww.me',
  'https://algorithm-visualizer-b963c.web.app',
  'https://algorithm-visualizer-b963c.firebaseapp.com',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
]

export function isAllowedOrigin(origin) {
  return Boolean(origin) && ALLOWED_ORIGINS.includes(origin)
}

export function setCors(req, res) {
  const origin = req.headers.origin
  if (isAllowedOrigin(origin)) {
    res.set('Access-Control-Allow-Origin', origin)
    res.set('Vary', 'Origin')
  }
  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization')
}
